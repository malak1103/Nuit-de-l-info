import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import AdminConsole from "./admin.jsx";
import UserHome from "./user-home.jsx";
import { API_URL } from "./api.js";
import "./styles.css";

async function request(path, body) {
  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  } catch {
    throw new Error("Impossible de joindre le serveur. Vérifie que le backend est démarré.");
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.message || "Une erreur est survenue.");
  return payload;
}

function saveLogin(payload, remember = false) {
  localStorage.removeItem("waveguard-auth");
  sessionStorage.removeItem("waveguard-auth");
  const storage = remember ? localStorage : sessionStorage;
  storage.setItem("waveguard-auth", JSON.stringify({
    accessToken: payload.accessToken,
    user: payload.user,
    expiresAt: payload.expiresAt
  }));
}

function readLogin() {
  for (const storage of [localStorage, sessionStorage]) {
    const saved = storage.getItem("waveguard-auth");
    if (!saved) continue;
    try {
      const session = JSON.parse(saved);
      if (Date.parse(session.expiresAt) > Date.now()) return session;
      storage.removeItem("waveguard-auth");
    } catch {
      storage.removeItem("waveguard-auth");
    }
  }
  return null;
}

function readPage() {
  const page = window.location.hash.replace(/^#/, "").split("?", 1)[0];
  if (page.startsWith("admin/")) return page;
  if (page.startsWith("user/")) return page;
  return ["signup", "forgot", "reset-password", "oauth"].includes(page) ? page : "signin";
}

function oauthErrorMessage() {
  const params = new URLSearchParams(window.location.hash.split("?")[1] || "");
  const messages = {
    oauth_unavailable: "This sign-in provider is not configured yet.",
    oauth_cancelled: "Sign-in was cancelled. You can try again.",
    account_exists: "An account already uses this email. Sign in with email and password.",
    oauth_failed: "Sign-in could not be completed. Please try again."
  };
  return messages[params.get("error")] || "";
}

function App() {
  const [page, setPage] = useState(readPage);
  const [oauthError, setOauthError] = useState("");
  const savedLogin = readLogin();

  useEffect(() => {
    const updatePage = () => setPage(readPage());
    window.addEventListener("hashchange", updatePage);
    return () => window.removeEventListener("hashchange", updatePage);
  }, []);

  useEffect(() => {
    if (page !== "oauth") return;
    const params = new URLSearchParams(window.location.hash.split("?")[1] || "");
    const code = params.get("code");
    if (!code) {
      setOauthError("The sign-in link has expired. Please try again.");
      window.location.hash = "signin";
      setPage("signin");
      return;
    }
    request("/auth/oauth/exchange", { code }).then((payload) => {
      saveLogin(payload);
      setOauthError("");
      navigate(payload.user?.role === "admin" ? "admin/dashboard" : "user/home");
    }).catch((error) => {
      setOauthError(error.message);
      window.location.hash = "signin";
      setPage("signin");
    });
  }, [page]);

  const navigate = (nextPage) => {
    window.location.hash = nextPage === "signin" ? "signin" : nextPage;
    setPage(nextPage);
  };

  if (page.startsWith("admin/")) {
    if (savedLogin?.user?.role !== "admin") {
      return (
        <main className="stage">
          <section className="auth-board access-denied-board">
            <h1>Administrator access</h1>
            <p>Please sign in with an administrator account to continue.</p>
            <a href="#signin" onClick={() => navigate("signin")}>Return to Sign In</a>
          </section>
        </main>
      );
    }
    return <AdminConsole route={page} auth={savedLogin} onNavigate={navigate} />;
  }

  if (page.startsWith("user/")) {
    if (!savedLogin?.accessToken || savedLogin.user?.role !== "user") {
      return (
        <main className="stage">
          <section className="auth-board access-denied-board">
            <h1>Connexion requise</h1>
            <p>Connecte-toi avec un compte surfeur pour accéder à cet espace.</p>
            <a href="#signin" onClick={() => navigate("signin")}>Retour à la connexion</a>
          </section>
        </main>
      );
    }
    return <UserHome auth={savedLogin} onNavigate={navigate} />;
  }

  if (page === "oauth") {
    return <main className="stage"><section className="auth-board access-denied-board"><h1>Signing you in…</h1><p>Please wait while WaveGuard finishes your secure sign-in.</p></section></main>;
  }

  const resetToken = new URLSearchParams(window.location.hash.split("?")[1] || "").get("token") || "";
  const signInNotice = oauthError || oauthErrorMessage();

  return (
    <main className="stage">
      <section className={`auth-board ${page}-board`} aria-label="WaveGuard account access">
        <img className="wave-panel" src="/images/surf-wave-panel.png" alt="Surfers riding a turquoise wave" />
        {page === "signup" && <SignUpPage onNavigate={navigate} />}
        {page === "forgot" && <ForgotPasswordPage onNavigate={navigate} />}
        {page === "reset-password" && <ResetPasswordPage token={resetToken} onNavigate={navigate} />}
        {page === "signin" && <SignInPage onNavigate={navigate} initialNotice={signInNotice} />}
      </section>
    </main>
  );
}

function AuthHeading({ title, children }) {
  return (
    <header className="auth-heading">
      <h1>{title}</h1>
      {children && <p>{children}</p>}
    </header>
  );
}

function TextField({ label, type = "text", placeholder, value, onChange, autoComplete, invalid, inputMode, maxLength }) {
  return (
    <label className={`field ${invalid ? "field-invalid" : ""}`}>
      <span className="field-label">{label}</span>
      <input
        type={type}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        autoComplete={autoComplete}
        aria-invalid={Boolean(invalid)}
        inputMode={inputMode}
        maxLength={maxLength}
        required
      />
    </label>
  );
}

function PasswordField({ label = "Password", placeholder = "enter your password", value, onChange, invalid, autoComplete = "new-password" }) {
  const [visible, setVisible] = useState(false);
  return (
    <label className={`field password-field ${invalid ? "field-invalid" : ""}`}>
      <span className="field-label">{label}</span>
      <span className="password-input-wrap">
        <input
          type={visible ? "text" : "password"}
          placeholder={placeholder}
          value={value}
          onChange={onChange}
          autoComplete={autoComplete}
          aria-invalid={Boolean(invalid)}
          required
        />
        <button
          className="password-toggle"
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? "Hide password" : "Show password"}
        >
          <EyeIcon crossed={!visible} />
        </button>
      </span>
      {invalid && <span className="field-error">{invalid}</span>}
    </label>
  );
}

function EyeIcon({ crossed }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="eye-icon">
      <path d="M2.2 12s3.2-6 9.8-6 9.8 6 9.8 6-3.2 6-9.8 6-9.8-6-9.8-6Z" fill="currentColor" />
      <circle cx="12" cy="12" r="3.1" fill="#f7fafc" />
      {crossed && <path d="M4 20 20 4" stroke="#f7fafc" strokeWidth="2.6" />}
    </svg>
  );
}

function GoogleMark() {
  return (
    <svg className="google-mark" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11c-.5 2.5-2 4.7-4.2 6.1v5h6.8c4-3.7 6-8.8 6-14.8Z" />
      <path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.8l-6.8-5c-1.8 1.2-4 1.9-6.7 1.9-5.2 0-9.6-3.5-11.2-8.2H5.8v5.1C9.2 39.6 16.1 44 24 44Z" />
      <path fill="#FBBC05" d="M12.8 27.9a12 12 0 0 1 0-7.7v-5.1H5.8a20 20 0 0 0 0 17.9l7-5.1Z" />
      <path fill="#EA4335" d="M24 11.9c3 0 5.7 1 7.8 3.1l5.9-5.9C34.1 5.8 29.5 4 24 4 16.1 4 9.2 8.4 5.8 15.1l7 5.1c1.6-4.8 6-8.3 11.2-8.3Z" />
    </svg>
  );
}

function FacebookMark() {
  return <span className="facebook-mark" aria-hidden="true">f</span>;
}

function SocialAuthButton({ provider, enabled, onClick }) {
  return (
    <button className="social-button" type="button" onClick={onClick} disabled={!enabled}>
      {provider === "Google" ? <GoogleMark /> : <FacebookMark />}
      <span>Continue with {provider}</span>
    </button>
  );
}

function useFormStatus() {
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  return { error, setError, notice, setNotice, busy, setBusy };
}

function SignInPage({ onNavigate, initialNotice = "" }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const status = useFormStatus();
  const [providers, setProviders] = useState(null);

  useEffect(() => {
    fetch(`${API_URL}/auth/providers`)
      .then((response) => response.json())
      .then((payload) => setProviders(payload.providers || {}))
      .catch(() => setProviders({}));
  }, []);

  async function submit(event) {
    event.preventDefault();
    status.setError("");
    status.setNotice("");
    status.setBusy(true);
    try {
      const payload = await request("/auth/login", { email, password });
      saveLogin(payload, remember);
      if (payload.user?.role === "admin") onNavigate("admin/dashboard");
      else onNavigate("user/home");
    } catch (error) {
      status.setError(error.message === "E-mail ou mot de passe incorrect." ? "You've entered a wrong password" : error.message);
    } finally {
      status.setBusy(false);
    }
  }

  function startSocialSignIn(provider) {
    window.location.assign(`${API_URL}/auth/${provider}`);
  }

  return (
    <>
      <AuthHeading title="Sign In">
        Don’t have an account? <a href="#signup" onClick={() => onNavigate("signup")}>Create now</a>
      </AuthHeading>
      <form className="signin-form" onSubmit={submit}>
        <TextField label="E-mail" type="email" placeholder="example@gmail.com" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        <div className={`signin-password ${status.error ? "has-error" : ""}`}>
          <PasswordField value={password} onChange={(e) => setPassword(e.target.value)} invalid={status.error} autoComplete="current-password" />
        </div>
        <div className="signin-options">
          <label className="checkbox-row">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            <span>Remember me</span>
          </label>
          <a href="#forgot" onClick={() => onNavigate("forgot")}>Forgot Password?</a>
        </div>
        <button className="primary-button signin-submit" type="submit" disabled={status.busy}>
          {status.busy ? "Signing in…" : "Sign in"}
        </button>
        <div className="or-divider"><span>OR</span></div>
        <div className="social-buttons">
          <SocialAuthButton provider="Google" enabled={providers === null || Boolean(providers.google)} onClick={() => startSocialSignIn("google")} />
          <SocialAuthButton provider="Facebook" enabled={providers === null || Boolean(providers.facebook)} onClick={() => startSocialSignIn("facebook")} />
        </div>
        {(status.notice || initialNotice || (providers && !providers.google && !providers.facebook && "Social sign-in is unavailable until provider credentials are configured.")) && <p className="form-notice" role="status">{status.notice || initialNotice || "Social sign-in is unavailable until provider credentials are configured."}</p>}
      </form>
    </>
  );
}

function toIsoDate(value) {
  const match = /^(\d{2})\/(\d{2})\/(\d{2})$/.exec(value);
  if (!match) return "";
  const [, day, month, shortYear] = match;
  const currentShortYear = new Date().getFullYear() % 100;
  const year = Number(shortYear) <= currentShortYear ? `20${shortYear}` : `19${shortYear}`;
  return `${year}-${month}-${day}`;
}

function SignUpPage({ onNavigate }) {
  const [name, setName] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [gender, setGender] = useState("female");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const status = useFormStatus();

  function updateBirthDate(value) {
    const digits = value.replace(/\D/g, "").slice(0, 6);
    const formatted = digits.length > 4
      ? `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`
      : digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
    setDateOfBirth(formatted);
  }

  async function submit(event) {
    event.preventDefault();
    status.setError("");
    status.setNotice("");
    if (password !== confirmPassword) {
      status.setError("The passwords do not match.");
      return;
    }
    if (!acceptedTerms) {
      status.setError("Please accept the Terms of use and privacy Policy.");
      return;
    }

    status.setBusy(true);
    try {
      const payload = await request("/auth/register", {
        name,
        email,
        password,
        dateOfBirth: toIsoDate(dateOfBirth),
        gender
      });
      saveLogin(payload);
      onNavigate("user/home");
    } catch (error) {
      status.setError(error.message);
    } finally {
      status.setBusy(false);
    }
  }

  return (
    <>
      <AuthHeading title="Sign Up">
        Already have an account? <a href="#signin" onClick={() => onNavigate("signin")}>Sign In now</a>
      </AuthHeading>
      <form className="signup-form" onSubmit={submit}>
        <TextField label="Full Name" placeholder="yasmine roukas" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        <div className="signup-birth-row">
          <TextField label="Date Of Birth" placeholder="DD/MM/YY" value={dateOfBirth} onChange={(e) => updateBirthDate(e.target.value)} autoComplete="bday" inputMode="numeric" maxLength={8} />
          <label className="field gender-field">
            <span className="field-label">Gender</span>
            <select value={gender} onChange={(e) => setGender(e.target.value)}>
              <option value="female">Female</option>
              <option value="male">Male</option>
              <option value="nonbinary">Non-binary</option>
              <option value="prefer-not-to-say">Prefer not to say</option>
            </select>
          </label>
        </div>
        <TextField label="Email" type="email" placeholder="example@gmail.com" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        <PasswordField value={password} onChange={(e) => setPassword(e.target.value)} />
        <PasswordField label="Password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} autoComplete="new-password" />
        <label className="checkbox-row terms-row">
          <input type="checkbox" checked={acceptedTerms} onChange={(e) => setAcceptedTerms(e.target.checked)} />
          <span>I accept the Terms of use and privacy Policy</span>
        </label>
        <button className="primary-button signup-submit" type="submit" disabled={status.busy}>
          {status.busy ? "Creating account…" : "Sign Up"}
        </button>
        {status.error && <p className="signup-error" role="alert">{status.error}</p>}
        {status.notice && <p className="signup-notice" role="status">{status.notice}</p>}
      </form>
    </>
  );
}

function ForgotPasswordPage({ onNavigate }) {
  const [email, setEmail] = useState("");
  const status = useFormStatus();

  async function submit(event) {
    event.preventDefault();
    status.setError("");
    status.setNotice("");
    status.setBusy(true);
    try {
      const payload = await request("/auth/forgot-password", { email });
      status.setNotice(payload.message || "If an account matches that email, a reset link will be sent.");
    } catch (error) {
      status.setError(error.message);
    } finally {
      status.setBusy(false);
    }
  }

  return (
    <>
      <AuthHeading title="Forgot Password?">
        No worries. Enter your email address and we’ll send<br /> you a link to reset your password.
      </AuthHeading>
      <form className="forgot-form" onSubmit={submit}>
        <TextField label="E-mail" type="email" placeholder="example@gmail.com" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        <button className="primary-button forgot-submit" type="submit" disabled={status.busy}>{status.busy ? "Sending…" : "Send Link"}</button>
        <div className="or-divider"><span>OR</span></div>
        <p className="forgot-footer">Don’t have an account? <a href="#signup" onClick={() => onNavigate("signup")}>Create now</a></p>
        {(status.error || status.notice) && <p className="form-notice" role={status.error ? "alert" : "status"}>{status.error || status.notice}</p>}
      </form>
    </>
  );
}

function ResetPasswordPage({ token, onNavigate }) {
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const status = useFormStatus();

  async function submit(event) {
    event.preventDefault();
    status.setError("");
    status.setNotice("");
    if (password !== confirmation) {
      status.setError("The passwords do not match.");
      return;
    }
    status.setBusy(true);
    try {
      const payload = await request("/auth/reset-password", { token, newPassword: password });
      status.setNotice(payload.message || "Password updated.");
    } catch (error) {
      status.setError(error.message);
    } finally {
      status.setBusy(false);
    }
  }

  return <>
    <AuthHeading title="Choose a new password">Use at least 8 characters for your new password.</AuthHeading>
    {!token ? <p className="form-notice" role="alert">This reset link is invalid. Request a new one.</p> : (
      <form className="reset-password-form" onSubmit={submit}>
        <PasswordField label="New password" value={password} onChange={(event) => setPassword(event.target.value)} />
        <PasswordField label="Confirm new password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
        <button className="primary-button forgot-submit" type="submit" disabled={status.busy || Boolean(status.notice)}>{status.busy ? "Updating…" : "Update Password"}</button>
        {(status.error || status.notice) && <p className="form-notice" role={status.error ? "alert" : "status"}>{status.error || status.notice}</p>}
      </form>
    )}
    <p className="forgot-footer reset-password-footer"><a href="#signin" onClick={() => onNavigate("signin")}>Return to Sign In</a></p>
  </>;
}

createRoot(document.getElementById("root")).render(<App />);
