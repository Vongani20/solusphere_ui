import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FaceSmileIcon } from "@heroicons/react/24/outline";
import Microsoft365Button from "../components/Microsoft365Button";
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
      {notice && <AuthAlert tone="info">{notice}</AuthAlert>}
      {error && <AuthAlert tone="error">{error}</AuthAlert>}

      <form onSubmit={handleSubmit} className={soft ? "soft-login space-y-5" : "space-y-4"}>
        <AuthField
          label="Username or Email"
          type="text"
          value={email}
          onChange={setEmail}
          placeholder={soft ? "Username or email" : "username or you@example.com"}
        />

        <AuthField
          label="Password"
          type="password"
          value={password}
          onChange={setPassword}
          placeholder={soft ? "Password" : "********"}
          action={
            soft ? null : (
              <Link to="/forgot-password" className="normal-case text-primary hover:underline">
                Forgot?
              </Link>
            )
          }
        />

        <button
          type="submit"
          disabled={loading}
          className="btn btn-primary w-full py-2.5 disabled:cursor-not-allowed disabled:opacity-60"
        >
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
        </>
      ) : (
        <div className="my-4 h-px bg-border-ui" />
      )}

      <button type="button" onClick={() => navigate("/face-login")} className={`auth-outline-btn ${soft ? "mb-4" : "mb-2.5"}`}>
        <FaceSmileIcon className="h-4 w-4" />
        Face Login
      </button>

      <Microsoft365Button className={soft ? "mb-6" : "mb-3.5"} onClick={() => navigate("/register")}>
        Create Outlook 365 Account
      </Microsoft365Button>

      <p className={`text-center font-medium ${soft ? "text-sm text-label" : "text-[10px] text-muted"}`}>
        Need an account?{" "}
        <Link to="/register" className={soft ? "soft-link" : "font-bold text-primary hover:underline"}>
          Register
        </Link>
      </p>
    </AuthLayout>
  );
}
