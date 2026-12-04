import {
  createHash,
  randomBytes,
  randomUUID,
  scrypt as callbackScrypt,
  timingSafeEqual
} from "node:crypto";
import { promisify } from "node:util";
import { saveStore, store } from "../data/store.js";

const scrypt = promisify(callbackScrypt);
const PASSWORD_KEY_LENGTH = 64;
const AUTH_SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

export function publicUser(user) {
  const { id, name, email, role, status, homeSpot, surfLevel, dateOfBirth, gender, createdAt, updatedAt } = user;
  return { id, name, email, role, status, homeSpot, surfLevel, dateOfBirth, gender, createdAt, updatedAt };
}

export async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = await scrypt(password, salt, PASSWORD_KEY_LENGTH);
  return { passwordSalt: salt, passwordHash: derivedKey.toString("hex") };
}

export async function passwordMatches(password, user) {
  const derivedKey = await scrypt(password, user.passwordSalt, PASSWORD_KEY_LENGTH);
  const savedKey = Buffer.from(user.passwordHash, "hex");
  return savedKey.length === derivedKey.length && timingSafeEqual(savedKey, derivedKey);
}

export function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

export function createAuthSession(userId) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + AUTH_SESSION_DURATION_MS).toISOString();

  store.authSessions.push({
    id: randomUUID(),
    userId,
    tokenHash: hashToken(token),
    createdAt: new Date().toISOString(),
    expiresAt
  });
  saveStore();

  return { token, expiresAt };
}

export function findAuthSession(token) {
  const tokenHash = hashToken(token);
  const session = store.authSessions.find((entry) => entry.tokenHash === tokenHash);
  if (!session) {
    return null;
  }

  if (Date.parse(session.expiresAt) <= Date.now()) {
    store.authSessions = store.authSessions.filter((entry) => entry.id !== session.id);
    saveStore();
    return null;
  }

  return session;
}
