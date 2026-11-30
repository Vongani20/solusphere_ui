import React from "react";
import { Link, useLocation } from "react-router-dom";
import {
  Bars3Icon,
  ChatBubbleLeftRightIcon,
  CheckCircleIcon,
  HomeIcon,
  VideoCameraIcon,
} from "@heroicons/react/24/outline";

const TABS = [
  { label: "Home", href: "/dashboard", icon: HomeIcon },
  { label: "Chat", href: "/user-chat", icon: ChatBubbleLeftRightIcon },
  { label: "Tasks", href: "/tasks", icon: CheckCircleIcon },
  { label: "Meet", href: "/meetings", icon: VideoCameraIcon },
];

/** Floating bottom navigation of the soft mobile design. "Menu" opens the full sidebar. */
export default function MobileTabBar({ chatCount = 0, taskCount = 0, onMenu }) {
  const { pathname } = useLocation();
  const counts = { "/user-chat": chatCount, "/tasks": taskCount };

  return (
    <nav className="soft-tabbar" aria-label="Main">
      {TABS.map(({ label, href, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        const count = counts[href] || 0;
        return (
          <Link key={href} to={href} className={`soft-tab ${active ? "active" : ""}`} aria-current={active ? "page" : undefined}>
            <span className="soft-tab-icon">
              <Icon className="h-5 w-5" aria-hidden="true" />
              {count > 0 ? <span className="soft-tab-badge">{count > 99 ? "99+" : count}</span> : null}
            </span>
            {label}
          </Link>
        );
      })}
      <button type="button" onClick={onMenu} className="soft-tab" aria-label="Open navigation">
        <span className="soft-tab-icon">
          <Bars3Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        Menu
      </button>
    </nav>
  );
}
