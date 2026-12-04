import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRightEndOnRectangleIcon, FaceSmileIcon } from "@heroicons/react/24/outline";
import AuthLayout, { AuthAlert, AuthField } from "../components/AuthLayout";
import { LOGOUT_REASON_KEY } from "../hooks/useIdleLogout";
import api, { getApiError, saveSession } from "../services/api";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const navigate = useNavigate();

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

      <form onSubmit={handleSubmit} className="space-y-5">
        <AuthField
          label="Username or Email"
          type="text"
          value={email}
          onChange={setEmail}
        />

        <AuthField
          label="Password"
          type="password"
          value={password}
          onChange={setPassword}
        />

        <button
          type="submit"
          disabled={loading}
          className="btn btn-primary w-full py-2.5 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <ArrowRightEndOnRectangleIcon className="h-5 w-5" />
          {loading ? "Signing in..." : "Sign In"}
        </button>
      </form>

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
    </AuthLayout>
  );
}
