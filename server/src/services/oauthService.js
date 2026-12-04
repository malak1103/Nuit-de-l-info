import { createHash, randomBytes, randomUUID } from "node:crypto";
import { saveStore, store } from "../data/store.js";
import { createAuthSession, hashPassword, hashToken, publicUser } from "../utils/security.js";

const STATE_TTL_MS = 10 * 60 * 1000;
const EXCHANGE_TTL_MS = 2 * 60 * 1000;
const oauthStates = new Map();

function facebookVersion() {
  return process.env.FACEBOOK_GRAPH_VERSION || "v27.0";
}

function providerConfig(provider) {
  if (provider === "google") {
    return {
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      redirectUri: process.env.GOOGLE_REDIRECT_URI
    };
  }
  return {
    clientId: process.env.FACEBOOK_CLIENT_ID,
    clientSecret: process.env.FACEBOOK_CLIENT_SECRET,
    redirectUri: process.env.FACEBOOK_REDIRECT_URI
  };
}

export function oauthProviderAvailability() {
  return Object.fromEntries(["google", "facebook"].map((provider) => {
    const config = providerConfig(provider);
    return [provider, Boolean(config.clientId && config.clientSecret && config.redirectUri)];
  }));
}

function frontendUrl(hash) {
  const url = new URL(process.env.FRONTEND_URL || "http://localhost:5173");
  if (process.env.NODE_ENV === "production" && url.protocol !== "https:") {
    throw new Error("FRONTEND_URL must use HTTPS in production.");
  }
  url.hash = hash;
  return url.href;
}

export function oauthFailureRedirect(reason = "oauth_failed") {
  return frontendUrl(`signin?error=${encodeURIComponent(reason)}`);
}

export function oauthSuccessRedirect(code) {
  return frontendUrl(`oauth?code=${encodeURIComponent(code)}`);
}

function cookieName(state) {
  return `waveguard_oauth_${state}`;
}

function requestCookie(req, name) {
  const cookies = req.get("cookie") || "";
  for (const pair of cookies.split(";")) {
    const separator = pair.indexOf("=");
    if (separator < 0 || pair.slice(0, separator).trim() !== name) continue;
    try { return decodeURIComponent(pair.slice(separator + 1).trim()); }
    catch { return ""; }
  }
  return "";
}

export function startOAuth(provider, req, res) {
  if (!new Set(["google", "facebook"]).has(provider)) return false;
  const config = providerConfig(provider);
  if (!config.clientId || !config.clientSecret || !config.redirectUri) return false;

  const now = Date.now();
  for (const [savedState, entry] of oauthStates) {
    if (entry.expiresAt <= now) oauthStates.delete(savedState);
  }
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  oauthStates.set(state, { provider, verifier, expiresAt: now + STATE_TTL_MS });
  res.cookie(cookieName(state), state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: STATE_TTL_MS,
    path: "/api/auth"
  });

  const authorizationUrl = provider === "google"
    ? new URL("https://accounts.google.com/o/oauth2/v2/auth")
    : new URL(`https://www.facebook.com/${facebookVersion()}/dialog/oauth`);
  authorizationUrl.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: provider === "google" ? "openid email profile" : "email,public_profile",
    state,
    ...(provider === "google" ? {
      code_challenge: createCodeChallenge(verifier),
      code_challenge_method: "S256"
    } : {})
  }).toString();
  res.redirect(302, authorizationUrl.href);
  return true;
}

function createCodeChallenge(verifier) {
  return createHash("sha256").update(verifier).digest("base64url");
}

async function postForm(url, fields) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields),
    signal: AbortSignal.timeout(10_000)
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error_description || payload.error?.message || "OAuth provider rejected the request.");
  return payload;
}

async function fetchProviderProfile(provider, code, verifier) {
  const config = providerConfig(provider);
  if (provider === "google") {
    const token = await postForm("https://oauth2.googleapis.com/token", {
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code,
      code_verifier: verifier,
      grant_type: "authorization_code",
      redirect_uri: config.redirectUri
    });
    const response = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${token.access_token}` },
      signal: AbortSignal.timeout(10_000)
    });
    const profile = await response.json().catch(() => ({}));
    if (!response.ok || !profile.sub || !profile.email || profile.email_verified !== true) {
      throw new Error("Google did not return a verified email address.");
    }
    return { subject: profile.sub, email: profile.email, name: profile.name || profile.email.split("@")[0] };
  }

  const version = facebookVersion();
  const tokenUrl = new URL(`https://graph.facebook.com/${version}/oauth/access_token`);
  tokenUrl.search = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    code,
    redirect_uri: config.redirectUri
  }).toString();
  const tokenResponse = await fetch(tokenUrl, { signal: AbortSignal.timeout(10_000) });
  const token = await tokenResponse.json().catch(() => ({}));
  if (!tokenResponse.ok || !token.access_token) throw new Error("Facebook rejected the authorization code.");
  const profileUrl = new URL(`https://graph.facebook.com/${version}/me`);
  profileUrl.search = new URLSearchParams({ fields: "id,name,email", access_token: token.access_token }).toString();
  const profileResponse = await fetch(profileUrl, { signal: AbortSignal.timeout(10_000) });
  const profile = await profileResponse.json().catch(() => ({}));
  if (!profileResponse.ok || !profile.id || !profile.email) throw new Error("Facebook did not provide an email address.");
  return { subject: profile.id, email: profile.email, name: profile.name || profile.email.split("@")[0] };
}

export async function finishOAuth(provider, req) {
  const { state, code, error } = req.query;
  const savedState = typeof state === "string" ? state : "";
  const entry = oauthStates.get(savedState);
  const hasCookie = savedState && requestCookie(req, cookieName(savedState)) === savedState;
  oauthStates.delete(savedState);
  if (!entry || entry.provider !== provider || entry.expiresAt <= Date.now() || !hasCookie) {
    throw Object.assign(new Error("OAuth state expired or invalid."), { code: "oauth_failed" });
  }
  if (error || typeof code !== "string") {
    throw Object.assign(new Error("OAuth sign-in was cancelled."), { code: "oauth_cancelled" });
  }

  const identity = await fetchProviderProfile(provider, code, entry.verifier);
  const account = store.oauthAccounts.find((item) => item.provider === provider && item.subject === identity.subject);
  let user = account && store.users.find((item) => item.id === account.userId);
  if (!user) {
    const email = identity.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      throw Object.assign(new Error("OAuth provider returned an invalid email."), { code: "oauth_failed" });
    }
    if (store.users.some((item) => item.email === email)) {
      throw Object.assign(new Error("This email already has an account. Sign in with email first."), { code: "account_exists" });
    }
    const timestamp = new Date().toISOString();
    const password = await hashPassword(randomBytes(48).toString("base64url"));
    user = {
      id: randomUUID(), name: identity.name.trim().slice(0, 80) || email.split("@")[0], email,
      role: "user", status: "active", homeSpot: "", surfLevel: "", dateOfBirth: "", gender: "",
      ...password, createdAt: timestamp, updatedAt: timestamp
    };
    store.users.push(user);
    store.oauthAccounts.push({ id: randomUUID(), provider, subject: identity.subject, userId: user.id, createdAt: timestamp });
    saveStore();
  }
  if (!user || user.status !== "active") {
    throw Object.assign(new Error("This account cannot sign in."), { code: "oauth_failed" });
  }

  const codeValue = randomBytes(32).toString("base64url");
  const createdAt = new Date().toISOString();
  store.oauthExchangeCodes = store.oauthExchangeCodes.filter((item) => Date.parse(item.expiresAt) > Date.now());
  store.oauthExchangeCodes.push({
    codeHash: hashToken(codeValue), userId: user.id, createdAt,
    expiresAt: new Date(Date.now() + EXCHANGE_TTL_MS).toISOString()
  });
  saveStore();
  return codeValue;
}

export function consumeOAuthExchangeCode(code) {
  if (typeof code !== "string" || code.length > 128) return null;
  const codeHash = hashToken(code);
  const entry = store.oauthExchangeCodes.find((item) => item.codeHash === codeHash);
  store.oauthExchangeCodes = store.oauthExchangeCodes.filter((item) => item.codeHash !== codeHash);
  if (!entry || Date.parse(entry.expiresAt) <= Date.now()) {
    saveStore();
    return null;
  }
  const user = store.users.find((item) => item.id === entry.userId && item.status === "active");
  if (!user) {
    saveStore();
    return null;
  }
  saveStore();
  const session = createAuthSession(user.id);
  return { user: publicUser(user), accessToken: session.token, expiresAt: session.expiresAt };
}
