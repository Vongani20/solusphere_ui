import React, { useRef, useState } from "react";
import { FaceSmileIcon } from "@heroicons/react/24/outline";
import UserAvatar from "./UserAvatar";
import EmojiPicker from "./EmojiPicker";
import { resolveImageUrl } from "../utils/assets";
import { formatDate } from "../utils/formatters";

const EMOJI_ONLY = /^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|‍|️|\s)+$/u;

function isEmojiOnly(text) {
  if (!text || !EMOJI_ONLY.test(text)) return false;
  const count = [...text.matchAll(/\p{Extended_Pictographic}/gu)].length;
  return count > 0 && count <= 3;
}

function groupReactions(reactions = [], currentUserId) {
  const groups = new Map();
  for (const reaction of reactions) {
    const group = groups.get(reaction.emoji) || { emoji: reaction.emoji, count: 0, names: [], mine: false };
    group.count += 1;
    group.names.push(reaction.user_id === currentUserId ? "You" : reaction.username);
    if (reaction.user_id === currentUserId) group.mine = true;
    groups.set(reaction.emoji, group);
  }
  return [...groups.values()];
}

function formatTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function ReadReceipt({ message, onLightBackground }) {
  if (message.read_at) {
    return (
      <span
        className={`inline-flex items-center font-semibold ${onLightBackground ? "text-sky-600" : "text-sky-200"}`}
        title={`Seen by ${message.receiver_username} · ${formatDate(message.read_at)}`}
      >
        <span aria-hidden="true" className="tracking-[-0.3em]">✓✓</span>
        <span className="ml-1.5">Seen {formatTime(message.read_at)}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1" title="Sent · not seen yet">
      <span aria-hidden="true">✓</span>
      <span>Sent</span>
    </span>
  );
}

export function TypingBubble({ user }) {
  return (
    <div className="flex items-end gap-2 sm:gap-3" aria-live="polite">
      <span className="hidden shrink-0 sm:block">
        <UserAvatar user={user} className="h-9 w-9" iconClassName="h-5 w-5" />
      </span>
      <div className="rounded-2xl bg-slate-100 px-4 py-3" title={`${user?.username || "They"} is typing`}>
        <span className="sr-only">{user?.username || "They"} is typing</span>
        <span className="typing-dots" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
      </div>
    </div>
  );
}

export function ChatMessageBubble({ message, ownMessage, currentUser, onReact, showReceipt = true }) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const reactButtonRef = useRef(null);
  const sender = { username: message.sender_username, image_url: message.sender_image_url };
  const attachmentUrl = resolveImageUrl(message.attachment_url);
  const emojiOnly = (message.message_type || "text") === "text" && isEmojiOnly(message.message);
  const reactionGroups = groupReactions(message.reactions, currentUser?.id);

  const react = (emoji) => {
    setPickerOpen(false);
    onReact?.(message, emoji);
  };

  return (
    <div className={`group flex items-end gap-2 sm:gap-3 ${ownMessage ? "justify-end" : "justify-start"}`}>
      {!ownMessage ? (
        <span className="hidden shrink-0 sm:block">
          <UserAvatar user={sender} className="h-9 w-9" iconClassName="h-5 w-5" />
        </span>
      ) : null}
      <div className={`flex min-w-0 max-w-[92%] items-center gap-1 sm:max-w-[82%] ${ownMessage ? "flex-row-reverse" : ""}`}>
        <div className="min-w-0">
          <div
            className={`rounded-lg ${
              emojiOnly
                ? "bg-transparent px-1 py-1"
                : ownMessage
                  ? "bubble-3d bg-primary px-4 py-3 text-white"
                  : "bubble-3d bg-slate-100 px-4 py-3 text-slate-900"
            }`}
          >
            {!emojiOnly ? (
              <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-xs font-bold">{sender.username}</span>
              </div>
            ) : null}

            {message.message_type === "image" && attachmentUrl ? (
              <a href={attachmentUrl} target="_blank" rel="noreferrer" className="block">
                <img
                  src={attachmentUrl}
                  alt={message.message || "Shared image"}
                  className="max-h-72 w-full rounded-md object-cover"
                />
              </a>
            ) : null}

            {message.message_type === "voice" && attachmentUrl ? (
              <audio controls preload="metadata" className="w-full max-w-sm">
                <source src={attachmentUrl} type={message.attachment_mime || "audio/webm"} />
              </audio>
            ) : null}

            {message.message ? (
              <p className={`whitespace-pre-wrap break-words ${emojiOnly ? "text-4xl leading-tight" : "text-sm"}`}>
                {message.message}
              </p>
            ) : null}

            <p
              className={`mt-2 flex flex-wrap items-center gap-x-2 text-[11px] ${
                emojiOnly || !ownMessage ? "text-slate-500" : "text-white/75"
              } ${ownMessage ? "justify-end" : ""}`}
            >
              <span>{formatDate(message.created_at)}</span>
              {ownMessage && showReceipt ? <ReadReceipt message={message} onLightBackground={emojiOnly} /> : null}
            </p>
          </div>

          {reactionGroups.length ? (
            <div className={`-mt-1.5 flex flex-wrap gap-1 px-2 ${ownMessage ? "justify-end" : ""}`}>
              {reactionGroups.map((group) => (
                <button
                  key={group.emoji}
                  type="button"
                  onClick={() => react(group.emoji)}
                  title={`${group.names.join(", ")} reacted ${group.emoji}`}
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-sm shadow-sm transition ${
                    group.mine
                      ? "border-primary/40 bg-sky-50 text-primary-dark"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <span className="leading-none">{group.emoji}</span>
                  {group.count > 1 ? <span className="text-xs font-semibold">{group.count}</span> : null}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="shrink-0 self-center">
          <button
            ref={reactButtonRef}
            type="button"
            onClick={() => setPickerOpen((open) => !open)}
            className="rounded-full p-1.5 text-slate-400 opacity-60 transition hover:bg-slate-100 hover:text-slate-700 focus:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
            aria-label="React to message"
            title="React"
          >
            <FaceSmileIcon className="h-5 w-5" />
          </button>
          {pickerOpen ? (
            <EmojiPicker
              quick
              anchorRef={reactButtonRef}
              align={ownMessage ? "right" : "left"}
              onSelect={react}
              onClose={() => setPickerOpen(false)}
            />
          ) : null}
        </div>
      </div>
      {ownMessage ? (
        <span className="hidden shrink-0 sm:block">
          <UserAvatar user={currentUser} className="h-9 w-9" iconClassName="h-5 w-5" />
        </span>
      ) : null}
    </div>
  );
}
