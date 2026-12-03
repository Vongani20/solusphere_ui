import React from "react";
import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom";
import Admin from "./pages/Admin";
import BPOAnalysis from "./pages/BPOAnalysis";
import Login from "./pages/login";
import Register from "./pages/register";
import Profile from "./pages/profile";
import Dashboard from "./pages/Dashboard";
import Events from "./pages/Events";
import FileUploads from "./pages/FileUploads";
import UserChat from "./pages/UserChat";
import FaceLogin from "./pages/FaceLogin";
import ForgotPassword from "./pages/ForgotPassword";
import HelpDesk from "./pages/helpdesk";
import Chatbot from "./pages/Chatbot";
import UpdatePassword from "./pages/UpdatePassword";
import CVBuilder from "./pages/CVBuilder";
import RFPBuilder from "./pages/RFPBuilder";
import Tasks from "./pages/Tasks";
import Meetings from "./pages/Meetings";
import Innovation from "./pages/Innovation";
import Birthdays from "./pages/Birthdays";
import AdminRoute from "./components/AdminRoute";
import ErrorBoundary from "./components/ErrorBoundary";
import ProtectedRoute from "./components/ProtectedRoute";
import { CallProvider } from "./context/CallContext";
import { GroupCallProvider } from "./context/GroupCallContext";
import { isEnabled } from "./config/features";
import useIdleLogout from "./hooks/useIdleLogout";
import usePresenceHeartbeat from "./hooks/usePresenceHeartbeat";

function AppShell({ children }) {
  usePresenceHeartbeat();
  useIdleLogout();
  return children;
}

function App() {
  const defaultRoute = localStorage.getItem("token") ? "/dashboard" : "/login";

  return (
    <Router>
      <ErrorBoundary>
        <CallProvider>
        <GroupCallProvider>
        <AppShell>
        <Routes>
        <Route path="/" element={<Navigate to={defaultRoute} replace />} />
        <Route path="/login" element={<Login />} />
        <Route path="/face-login" element={<FaceLogin />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/register" element={<Register />} />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/birthdays"
          element={!isEnabled("/birthdays") ? <Navigate to="/dashboard" replace /> : (
            <ProtectedRoute>
              <Birthdays />
            </ProtectedRoute>
          )}
        />
        <Route
          path="/profile"
          element={!isEnabled("/profile") ? <Navigate to="/dashboard" replace /> : (
            <ProtectedRoute>
              <Profile />
            </ProtectedRoute>
          )}
        />
        <Route
          path="/update-password"
          element={!isEnabled("/update-password") ? <Navigate to="/dashboard" replace /> : (
            <ProtectedRoute>
              <UpdatePassword />
            </ProtectedRoute>
          )}
        />
        <Route
          path="/events"
          element={!isEnabled("/events") ? <Navigate to="/dashboard" replace /> : (
            <ProtectedRoute>
              <Events />
            </ProtectedRoute>
          )}
        />
        <Route
          path="/user-chat"
          element={!isEnabled("/user-chat") ? <Navigate to="/dashboard" replace /> : (
            <ProtectedRoute>
              <UserChat />
            </ProtectedRoute>
          )}
        />
        <Route
          path="/helpdesk"
          element={!isEnabled("/helpdesk") ? <Navigate to="/dashboard" replace /> : (
            <ProtectedRoute>
              <HelpDesk />
            </ProtectedRoute>
          )}
        />
        <Route
          path="/chatbot"
          element={!isEnabled("/chatbot") ? <Navigate to="/dashboard" replace /> : (
            <ProtectedRoute>
              <Chatbot />
            </ProtectedRoute>
          )}
        />
        <Route
          path="/bpo"
          element={!isEnabled("/bpo") ? <Navigate to="/dashboard" replace /> : (
            <ProtectedRoute>
              <BPOAnalysis />
            </ProtectedRoute>
          )}
        />
        <Route
          path="/uploads"
          element={!isEnabled("/uploads") ? <Navigate to="/dashboard" replace /> : (
            <ProtectedRoute>
              <FileUploads />
            </ProtectedRoute>
          )}
        />
        <Route
          path="/cv-builder"
          element={!isEnabled("/cv-builder") ? <Navigate to="/dashboard" replace /> : (
            <ProtectedRoute>
              <CVBuilder />
            </ProtectedRoute>
          )}
        />
        <Route
          path="/innovation"
          element={!isEnabled("/innovation") ? <Navigate to="/dashboard" replace /> : (
            <ProtectedRoute>
              <Innovation />
            </ProtectedRoute>
          )}
        />
        <Route
          path="/tasks"
          element={!isEnabled("/tasks") ? <Navigate to="/dashboard" replace /> : (
            <ProtectedRoute>
              <Tasks />
            </ProtectedRoute>
          )}
        />
        <Route
          path="/meetings"
          element={!isEnabled("/meetings") ? <Navigate to="/dashboard" replace /> : (
            <ProtectedRoute>
              <Meetings />
            </ProtectedRoute>
          )}
        />
        <Route
          path="/rfp-builder"
          element={!isEnabled("/rfp-builder") ? <Navigate to="/dashboard" replace /> : (
            <ProtectedRoute>
              <RFPBuilder />
            </ProtectedRoute>
          )}
        />
        <Route
          path="/admin"
          element={
            <ProtectedRoute>
              <AdminRoute>
                <Admin />
              </AdminRoute>
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to={defaultRoute} replace />} />
        </Routes>
        </AppShell>
        </GroupCallProvider>
        </CallProvider>
      </ErrorBoundary>
    </Router>
  );
}

export default App;
