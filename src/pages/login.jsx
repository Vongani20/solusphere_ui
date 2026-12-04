import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRightEndOnRectangleIcon, FaceSmileIcon } from "@heroicons/react/24/outline";
import AuthLayout, { AuthAlert, AuthField } from "../components/AuthLayout";
import { LOGOUT_REASON_KEY } from "../hooks/useIdleLogout";
import api, { getApiError, saveSession } from "../services/api";
import { useSoftUi } from "../utils/softUi";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const navigate = useNavigate();
  const soft = useSoftUi();

  useEffect(() => {
    if (sessionStorage.getItem(LOGOUT_REASON_KEY) !== "inactive") return;
    sessionStorage.removeItem(LOGOUT_REASON_KEY);
    setNotice("You were signed out after 5 minutes of inactivity.");
  }, []);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError("");

    try {
      const res = await api.post("/auth/login", { email, password });
      saveSession({ token: res.data.token, user: res.data.user });
      navigate(res.data.face_required ? "/profile" : "/dashboard");
    } catch (err) {
      setError(getApiError(err, "Login failed. Please try again."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="Sign In">
      {notice && <AuthAlert tone="info" onClose={() => setNotice("")}>{notice}</AuthAlert>}
      {error && <AuthAlert tone="error" onClose={() => setError("")}>{error}</AuthAlert>}

      <form onSubmit={handleSubmit} className={soft ? "soft-login space-y-5" : "space-y-5"}>
        <AuthField
          label="Username or Email"
          type="text"
          value={email}
          onChange={setEmail}
          placeholder={soft ? "Username or email" : undefined}
        />

        <AuthField
          label="Password"
          type="password"
          value={password}
          onChange={setPassword}
          placeholder={soft ? "Password" : undefined}
        />

        <button
          type="submit"
          disabled={loading}
          className="btn btn-primary w-full py-2.5 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {!soft && <ArrowRightEndOnRectangleIcon className="h-5 w-5" />}
          {loading ? "Signing in..." : "Sign In"}
        </button>
      </form>

      {soft ? (
        <>
          <p className="mt-5 text-center text-sm text-label">
            Forgotten your password?{" "}
            <Link to="/forgot-password" className="soft-link">
              Reset it
            </Link>
          </p>
          <div className="soft-or">or</div>
          <button type="button" onClick={() => navigate("/face-login")} className="auth-outline-btn mb-6">
            <FaceSmileIcon className="h-4 w-4" />
            Face Login
          </button>
          <p className="text-center text-sm font-medium text-label">
            Need an account?{" "}
            <Link to="/register" className="soft-link">
              Register
            </Link>
          </p>
        </>
      ) : (
        <>
          <button type="button" onClick={() => navigate("/face-login")} className="auth-outline-btn mt-3">
            <FaceSmileIcon className="h-5 w-5" />
            Face Login
          </button>
          <nav className="auth-links mt-6">
            <Link to="/register" className="auth-link-primary">
              Create account
            </Link>
            <Link to="/forgot-password" className="auth-link-muted">
              Forgot password?
            </Link>
          </nav>
        </>
      )}
    </AuthLayout>
  );
}
