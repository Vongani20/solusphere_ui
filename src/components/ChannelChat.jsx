import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftOnRectangleIcon,
  ArrowPathIcon,
  ChevronLeftIcon,
  FaceSmileIcon,
  HashtagIcon,
  MicrophoneIcon,
  PaperAirplaneIcon,
  PencilSquareIcon,
  PhoneIcon,
  PhotoIcon,
  PlusIcon,
  StopIcon,
  UserGroupIcon,
  UserIcon,
  UserMinusIcon,
  UserPlusIcon,
  VideoCameraIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import UserAvatar from "./UserAvatar";
import EmojiPicker from "./EmojiPicker";
import GroupCallPicker from "./GroupCallPicker";
import { PresenceIndicator } from "./PresenceIndicator";
import { ChatMessageBubble } from "./ChatMessageBubble";
import { GROUP_CALL_MAX, useGroupCall } from "../context/GroupCallContext";
import { useCall } from "../context/CallContext";
import api, { getApiError, getStoredUser } from "../services/api";

const PAGE_SIZE = 50;
const CHANNEL_MAX_MEMBERS = 200;
const CHANNEL_COLORS = [
  "bg-sky-600",
  "bg-emerald-600",
  "bg-violet-600",
  "bg-amber-600",
  "bg-rose-600",
  "bg-teal-600",
  "bg-indigo-600",
];

function ChannelBadge({ channel, size = "h-11 w-11" }) {
  const color = CHANNEL_COLORS[(channel?.id || 0) % CHANNEL_COLORS.length];
  const initials = (channel?.name || "#")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => [...word][0])
    .join("")
    .toUpperCase();
  return (
    <span className={`flex ${size} shrink-0 items-center justify-center rounded-xl ${color} text-sm font-bold text-white`} aria-hidden="true">
      {initials || <HashtagIcon className="h-5 w-5" />}
    </span>
  );
}

function channelPreview(channel) {
  if (!channel.latest_message) return "No messages yet";
  if (channel.latest_message_type === "system" || !channel.latest_sender) return channel.latest_message;
  return `${channel.latest_sender}: ${channel.latest_message}`;
}

// Merge messages by id, oldest first, so polling and sending never duplicate a message.
function mergeMessages(current, incoming) {
  if (!incoming.length) return current;
  const byId = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

function SystemNote({ message }) {
  return (
    <div className="flex justify-center px-2">
      <p className="max-w-full rounded-full bg-slate-100 px-3 py-1 text-center text-xs font-medium text-slate-500">
        {message.message}
      </p>
    </div>
  );
}

function MembersDialog({ channel, currentUserId, busy, error, onClose, onAdd, onRemove, onLeave, onSave }) {
  const isOwner = channel.my_role === "owner";
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(channel.name);
  const [description, setDescription] = useState(channel.description || "");

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const save = async (event) => {
    event.preventDefault();
    if (await onSave(name, description)) setEditing(false);
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/70 p-4" role="dialog" aria-modal="true" aria-label="Channel members">
      <div className="flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          {editing ? (
            <form onSubmit={save} className="min-w-0 flex-1 space-y-2">
              <input
                autoFocus
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={80}
                className="input w-full"
                aria-label="Channel name"
              />
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                maxLength={500}
                rows={2}
                placeholder="What is this channel for? (optional)"
                className="input w-full resize-none"
                aria-label="Channel description"
              />
              <div className="flex gap-2">
                <button type="submit" disabled={!name.trim() || busy} className="btn btn-primary px-3 py-1.5 text-sm disabled:opacity-50">
                  Save
                </button>
                <button type="button" onClick={() => setEditing(false)} className="btn btn-secondary px-3 py-1.5 text-sm">
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <div className="flex min-w-0 items-center gap-3">
              <ChannelBadge channel={channel} />
              <div className="min-w-0">
                <h2 className="truncate text-lg font-bold text-slate-950">{channel.name}</h2>
                <p className="text-sm text-slate-500">
                  {channel.member_count} member{channel.member_count === 1 ? "" : "s"}
                </p>
                {channel.description ? <p className="mt-1 break-words text-sm text-slate-600">{channel.description}</p> : null}
              </div>
            </div>
          )}
          <div className="flex shrink-0 items-center">
            {isOwner && !editing ? (
              <button type="button" onClick={() => setEditing(true)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Rename channel" title="Rename channel">
                <PencilSquareIcon className="h-5 w-5" />
              </button>
            ) : null}
            <button type="button" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Close">
              <XMarkIcon className="h-5 w-5" />
            </button>
          </div>
        </div>

        {error ? <p className="border-b border-rose-100 bg-rose-50 px-5 py-2 text-sm font-medium text-rose-700">{error}</p> : null}

        <div className="flex-1 space-y-1 overflow-y-auto px-3 py-2">
          {(channel.members || []).map((member) => {
            const isMe = member.user_id === currentUserId;
            return (
              <div key={member.user_id} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-slate-50">
                <UserAvatar user={{ username: member.username, image_url: member.image_url }} className="h-9 w-9" iconClassName="h-5 w-5" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-semibold text-slate-900">
                      {member.username}
                      {isMe ? " (you)" : ""}
                    </span>
                    {member.role === "owner" ? (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800">Owner</span>
                    ) : null}
                    <PresenceIndicator user={{ ...member, id: member.user_id }} showLabel />
                  </div>
                  <p className="truncate text-xs text-slate-500">{member.email}</p>
                </div>
                {isOwner && !isMe ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onRemove(member)}
                    className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                    aria-label={`Remove ${member.username}`}
                    title={`Remove ${member.username}`}
                  >
                    <UserMinusIcon className="h-5 w-5" />
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap justify-between gap-2 border-t border-slate-200 px-5 py-4">
          <button type="button" disabled={busy} onClick={onLeave} className="btn btn-secondary inline-flex items-center gap-2 text-rose-700 disabled:opacity-50">
            <ArrowLeftOnRectangleIcon className="h-5 w-5" />
            Leave
          </button>
          <button
            type="button"
            disabled={busy || channel.member_count >= CHANNEL_MAX_MEMBERS}
            onClick={onAdd}
            className="btn btn-primary inline-flex items-center gap-2 disabled:opacity-50"
          >
            <UserPlusIcon className="h-5 w-5" />
            Add people
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Team channels: a list of my channels and the open channel's conversation.
 * `switcher` is the Direct / Channels toggle shown at the top of the list.
 */
export default function ChannelChat({ switcher, onUnreadChange }) {
  const currentUser = getStoredUser();
  const currentUserId = currentUser?.id;
  const [channels, setChannels] = useState([]);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState("");
  const [notice, setNotice] = useState("");
  const [activeId, setActiveId] = useState(null);
  const [channel, setChannel] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [recording, setRecording] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [chatError, setChatError] = useState("");
  const [picker, setPicker] = useState(null); // "create" | "add" | "call"
  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [membersOpen, setMembersOpen] = useState(false);
  const [dialogBusy, setDialogBusy] = useState(false);
  const [dialogError, setDialogError] = useState("");
  const { startGroupCall, inGroupCall, groupBusy } = useGroupCall();
  const { inCall, busy: callBusy } = useCall();

  const scrollRef = useRef(null);
  const keepScrollRef = useRef(null);
  const imageInputRef = useRef(null);
  const draftInputRef = useRef(null);
  const emojiButtonRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const voiceChunksRef = useRef([]);
  const activeIdRef = useRef(null);
  activeIdRef.current = activeId;

  const lastMessageId = messages.length ? messages[messages.length - 1].id : 0;
  const otherMemberIds = useMemo(
    () => (channel?.members || []).map((member) => member.user_id).filter((id) => id !== currentUserId),
    [channel, currentUserId]
  );
  const callDisabled = !otherMemberIds.length || inCall || callBusy || inGroupCall || groupBusy;

  useEffect(() => {
    onUnreadChange?.(channels.reduce((sum, item) => sum + (item.unread_count || 0), 0));
  }, [channels, onUnreadChange]);

  const loadChannels = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await api.get("/channels", { params: { _ts: Date.now() } });
      const loaded = res.data.channels || [];
      // The open channel is read as it is shown, so never show it as unread.
      setChannels(loaded.map((item) => (item.id === activeIdRef.current ? { ...item, unread_count: 0 } : item)));
      setListError("");
    } catch (err) {
      setListError(getApiError(err, "Failed to load channels."));
    } finally {
      setLoadingList(false);
    }
  }, []);

  const lostChannel = useCallback(
    (message = "You are no longer a member of that channel.") => {
      setActiveId(null);
      setChannel(null);
      setMessages([]);
      setMembersOpen(false);
      setNotice(message);
      loadChannels();
    },
    [loadChannels]
  );

  const loadChannel = useCallback(
    async (channelId) => {
      try {
        const res = await api.get(`/channels/${channelId}`, { params: { _ts: Date.now() } });
        if (activeIdRef.current !== channelId) return;
        setChannel(res.data.channel);
        setChannels((items) =>
          items.map((item) =>
            item.id === channelId
              ? { ...item, name: res.data.channel.name, member_count: res.data.channel.member_count, my_role: res.data.channel.my_role }
              : item
          )
        );
      } catch (err) {
        if (err?.response?.status === 404) lostChannel();
      }
    },
    [lostChannel]
  );

  useEffect(() => {
    loadChannels();
    const timer = window.setInterval(() => {
      if (!document.hidden) loadChannels();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [loadChannels]);

  // Open a channel: details plus the latest page of messages.
  useEffect(() => {
    setMessages([]);
    setChannel(null);
    setHasOlder(false);
    setChatError("");
    setDraft("");
    setEmojiOpen(false);
    if (!activeId) return undefined;
    let cancelled = false;
    setLoadingMessages(true);
    loadChannel(activeId);
    api
      .get(`/channels/${activeId}/messages`, { params: { limit: PAGE_SIZE, _ts: Date.now() } })
      .then((res) => {
        if (cancelled) return;
        const loaded = res.data.messages || [];
        setMessages(loaded);
        setHasOlder(loaded.length >= PAGE_SIZE);
        setChannels((items) => items.map((item) => (item.id === activeId ? { ...item, unread_count: 0 } : item)));
      })
      .catch((err) => {
        if (cancelled) return;
        if (err?.response?.status === 404) lostChannel();
        else setChatError(getApiError(err, "Failed to load messages."));
      })
      .finally(() => {
        if (!cancelled) setLoadingMessages(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeId, loadChannel, lostChannel]);

  // While a channel is open, fetch only what is new every few seconds.
  useEffect(() => {
    if (!activeId || loadingMessages) return undefined;
    const poll = async () => {
      if (document.hidden) return;
      try {
        const res = await api.get(`/channels/${activeId}/messages`, {
          params: { after_id: lastMessageId, limit: 100, _ts: Date.now() },
        });
        const fresh = res.data.messages || [];
        if (!fresh.length || activeIdRef.current !== activeId) return;
        setMessages((items) => mergeMessages(items, fresh));
        const latest = fresh[fresh.length - 1];
        setChannels((items) =>
          items.map((item) =>
            item.id === activeId
              ? {
                  ...item,
                  unread_count: 0,
                  latest_message: latest.message || (latest.message_type === "image" ? "Photo" : "Voice note"),
                  latest_message_type: latest.message_type,
                  latest_sender: latest.message_type === "system" ? "" : latest.sender_username,
                  latest_message_at: latest.created_at,
                }
              : item
          )
        );
        // Someone joined, left or renamed the channel: refresh its details.
        if (fresh.some((message) => message.message_type === "system")) loadChannel(activeId);
      } catch (err) {
        if (err?.response?.status === 404) lostChannel();
      }
    };
    const timer = window.setInterval(poll, 4000);
    return () => window.clearInterval(timer);
  }, [activeId, lastMessageId, loadingMessages, loadChannel, lostChannel]);

  // Stay at the bottom as messages arrive; keep the reading position when older ones load.
  useLayoutEffect(() => {
    const box = scrollRef.current;
    if (!box) return;
    if (keepScrollRef.current != null) {
      box.scrollTop = box.scrollHeight - keepScrollRef.current;
      keepScrollRef.current = null;
      return;
    }
    box.scrollTop = box.scrollHeight;
  }, [lastMessageId, activeId]);

  useEffect(() => {
    return () => {
      mediaRecorderRef.current?.stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  const loadOlder = async () => {
    if (!activeId || !messages.length || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const res = await api.get(`/channels/${activeId}/messages`, {
        params: { before_id: messages[0].id, limit: PAGE_SIZE, _ts: Date.now() },
      });
      const older = res.data.messages || [];
      const box = scrollRef.current;
      if (box) keepScrollRef.current = box.scrollHeight - box.scrollTop;
      setMessages((items) => mergeMessages(items, older));
      setHasOlder(older.length >= PAGE_SIZE);
      if (!older.length) keepScrollRef.current = null;
    } catch (err) {
      setChatError(getApiError(err, "Failed to load older messages."));
    } finally {
      setLoadingOlder(false);
    }
  };

  const addSentMessage = (message) => {
    setMessages((items) => mergeMessages(items, [message]));
    setChannels((items) => {
      const current = items.find((item) => item.id === message.channel_id);
      if (!current) return items;
      const updated = {
        ...current,
        latest_message: message.message || (message.message_type === "image" ? "Photo" : "Voice note"),
        latest_message_type: message.message_type,
        latest_sender: message.sender_username,
        latest_message_at: message.created_at,
      };
      return [updated, ...items.filter((item) => item.id !== message.channel_id)];
    });
  };

  const handleSendError = (err, fallback) => {
    if (err?.response?.status === 404) lostChannel();
    else setChatError(getApiError(err, fallback));
  };

  const sendText = async (event) => {
    event.preventDefault();
    const body = draft.trim();
    if (!activeId || !body || sending) return;
    setSending(true);
    setChatError("");
    try {
      const res = await api.post(`/channels/${activeId}/messages`, { message: body });
      addSentMessage(res.data.message);
      setDraft("");
    } catch (err) {
      handleSendError(err, "Failed to send message.");
    } finally {
      setSending(false);
    }
  };

  const sendAttachment = async (file, messageType) => {
    if (!activeId || sending) return;
    const formData = new FormData();
    formData.append("message_type", messageType);
    formData.append("file", file);
    setSending(true);
    setChatError("");
    try {
      const res = await api.post(`/channels/${activeId}/messages`, formData);
      addSentMessage(res.data.message);
    } catch (err) {
      handleSendError(err, "Failed to send attachment.");
    } finally {
      setSending(false);
    }
  };

  const handleImageSelect = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) await sendAttachment(file, "image");
  };

  const startRecording = async () => {
    if (!activeId || sending || recording) return;
    setChatError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredTypes = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"];
      const mimeType = preferredTypes.find((type) => MediaRecorder.isTypeSupported(type)) || "";
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      voiceChunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) voiceChunksRef.current.push(event.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const blobType = recorder.mimeType || "audio/webm";
        const blob = new Blob(voiceChunksRef.current, { type: blobType });
        voiceChunksRef.current = [];
        if (!blob.size) return;
        const extension = blobType.includes("ogg") ? ".ogg" : ".webm";
        await sendAttachment(new File([blob], `voice-note${extension}`, { type: blobType }), "voice");
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch (err) {
      setChatError(getApiError(err, "Microphone access is required to record voice notes."));
    }
  };

  const stopRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === "inactive") return;
    recorder.stop();
    setRecording(false);
  };

  const insertEmoji = (emoji) => {
    const input = draftInputRef.current;
    const start = input?.selectionStart ?? draft.length;
    const end = input?.selectionEnd ?? draft.length;
    setDraft(draft.slice(0, start) + emoji + draft.slice(end));
    window.requestAnimationFrame(() => {
      if (!input) return;
      input.focus();
      const caret = start + emoji.length;
      input.setSelectionRange(caret, caret);
    });
  };

  const reactToMessage = async (message, emoji) => {
    const previous = message.reactions || [];
    const mine = previous.find((item) => item.user_id === currentUserId);
    const optimistic = previous.filter((item) => item.user_id !== currentUserId);
    if (!mine || mine.emoji !== emoji) {
      optimistic.push({ user_id: currentUserId, username: currentUser?.username || "You", emoji });
    }
    const setReactions = (reactions) =>
      setMessages((items) => items.map((item) => (item.id === message.id ? { ...item, reactions } : item)));
    setReactions(optimistic);
    try {
      const res = await api.post(`/channels/${activeId}/messages/${message.id}/reactions`, { emoji });
      setReactions(res.data.reactions || []);
    } catch (err) {
      setReactions(previous);
      handleSendError(err, "Could not add reaction.");
    }
  };

  const openChannel = (id) => {
    setNotice("");
    setActiveId(id);
  };

  const openCreate = () => {
    setNewName("");
    setNewDescription("");
    setDialogError("");
    setPicker("create");
  };

  const createChannel = async (userIds) => {
    setDialogBusy(true);
    setDialogError("");
    try {
      const res = await api.post("/channels", { name: newName, description: newDescription, user_ids: userIds });
      const created = res.data.channel;
      setPicker(null);
      setChannels((items) => [{ ...created, unread_count: 0 }, ...items.filter((item) => item.id !== created.id)]);
      openChannel(created.id);
    } catch (err) {
      setDialogError(getApiError(err, "Could not create the channel."));
    } finally {
      setDialogBusy(false);
    }
  };

  const runMemberAction = async (request, fallback) => {
    setDialogBusy(true);
    setDialogError("");
    try {
      const res = await request();
      if (res.data.left) {
        lostChannel("");
        return true;
      }
      setChannel(res.data.channel);
      setChannels((items) =>
        items.map((item) =>
          item.id === res.data.channel.id
            ? { ...item, name: res.data.channel.name, member_count: res.data.channel.member_count, my_role: res.data.channel.my_role }
            : item
        )
      );
      return true;
    } catch (err) {
      if (err?.response?.status === 404) lostChannel();
      else setDialogError(getApiError(err, fallback));
      return false;
    } finally {
      setDialogBusy(false);
    }
  };

  const addPeople = async (userIds) => {
    const ok = await runMemberAction(() => api.post(`/channels/${activeId}/members`, { user_ids: userIds }), "Could not add people.");
    if (ok) {
      setPicker(null);
      setMembersOpen(true);
    }
  };

  const removeMember = (member) => {
    if (!window.confirm(`Remove ${member.username} from ${channel.name}?`)) return;
    runMemberAction(() => api.delete(`/channels/${activeId}/members/${member.user_id}`), "Could not remove that person.");
  };

  const leaveChannel = () => {
    const last = channel.member_count <= 1;
    const text = last
      ? `You are the last member. Leaving deletes ${channel.name} and its messages. Leave?`
      : `Leave ${channel.name}? You will stop seeing its messages.`;
    if (!window.confirm(text)) return;
    runMemberAction(() => api.delete(`/channels/${activeId}/members/${currentUserId}`), "Could not leave the channel.");
  };

  const saveDetails = (name, description) =>
    runMemberAction(() => api.patch(`/channels/${activeId}`, { name, description }), "Could not rename the channel.");

  const startChannelCall = (type) => {
    if (callDisabled) return;
    if (otherMemberIds.length <= GROUP_CALL_MAX - 1) {
      startGroupCall(otherMemberIds, type);
      return;
    }
    setPicker("call");
  };

  const activeChannel = channel || channels.find((item) => item.id === activeId) || null;

  return (
    <>
      <div className="mx-auto grid max-w-7xl gap-4 lg:grid-cols-[20rem_minmax(0,1fr)] lg:gap-6 xl:grid-cols-[22rem_minmax(0,1fr)]">
        <section className={`card min-w-0 lg:h-[calc(100dvh-7rem)] lg:overflow-y-auto ${activeId ? "hidden lg:block" : ""}`}>
          {switcher}
          <div className="mb-5 flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-900 text-white">
                <UserGroupIcon className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <h1 className="truncate text-xl font-bold text-slate-950">Team Channels</h1>
                <p className="text-sm text-slate-500">
                  {channels.length} channel{channels.length === 1 ? "" : "s"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={loadChannels}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-950"
              aria-label="Refresh channels"
            >
              <ArrowPathIcon className={`h-5 w-5 ${loadingList ? "animate-spin" : ""}`} />
            </button>
          </div>

          <button type="button" onClick={openCreate} className="btn btn-primary mb-5 inline-flex w-full items-center justify-center gap-2">
            <PlusIcon className="h-5 w-5" />
            New channel
          </button>

          {listError ? (
            <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm font-medium text-rose-800">{listError}</div>
          ) : null}
          {notice ? (
            <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm font-medium text-amber-900">{notice}</div>
          ) : null}

          <div className="space-y-2">
            {channels.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm font-medium text-slate-500">
                {loadingList ? "Loading channels..." : "No channels yet. Create one for your team."}
              </div>
            ) : (
              channels.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => openChannel(item.id)}
                  className={`lift-3d flex w-full items-center gap-3 rounded-lg border p-3 text-left ${
                    activeId === item.id
                      ? "border-primary bg-primary/5"
                      : item.unread_count > 0
                        ? "border-primary/30 bg-primary/5 hover:border-primary/40"
                        : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  <ChannelBadge channel={item} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate font-bold text-slate-950">{item.name}</p>
                      <span className="inline-flex shrink-0 items-center gap-0.5 text-xs text-slate-400" title={`${item.member_count} members`}>
                        <UserIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        {item.member_count}
                      </span>
                    </div>
                    <p className={`truncate text-sm ${item.unread_count > 0 ? "font-semibold text-slate-700" : "text-slate-500"}`}>
                      {channelPreview(item)}
                    </p>
                  </div>
                  {item.unread_count > 0 ? (
                    <span className="inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-primary px-2 text-xs font-bold text-white" title="Unread messages">
                      {item.unread_count > 99 ? "99+" : item.unread_count}
                    </span>
                  ) : null}
                </button>
              ))
            )}
          </div>
        </section>

        <section
          className={`chat-panel card min-w-0 flex-col overflow-hidden !p-3 sm:!p-5 h-[calc(100dvh-6rem)] min-h-[26rem] sm:h-[calc(100dvh-7rem)] ${
            activeId ? "flex" : "hidden lg:flex"
          }`}
        >
          {activeId && activeChannel ? (
            <>
              <div className="mb-3 flex items-center justify-between gap-2 border-b border-slate-200 pb-3 sm:mb-5 sm:gap-3 sm:pb-4">
                <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                  <button
                    type="button"
                    onClick={() => setActiveId(null)}
                    className="-ml-1 rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
                    aria-label="Back to channels"
                  >
                    <ChevronLeftIcon className="h-6 w-6" />
                  </button>
                  <button type="button" onClick={() => setMembersOpen(true)} className="flex min-w-0 items-center gap-2 rounded-lg text-left sm:gap-3" title="Members and settings">
                    <ChannelBadge channel={activeChannel} />
                    <span className="min-w-0">
                      <span className="block truncate text-base font-bold text-slate-950 sm:text-xl">{activeChannel.name}</span>
                      <span className="block truncate text-xs text-slate-500 sm:text-sm">
                        {activeChannel.member_count} member{activeChannel.member_count === 1 ? "" : "s"}
                        {activeChannel.description ? ` · ${activeChannel.description}` : ""}
                      </span>
                    </span>
                  </button>
                </div>
                <div className="flex shrink-0 items-center gap-1 sm:gap-2">
                  <button
                    type="button"
                    onClick={() => startChannelCall("audio")}
                    disabled={callDisabled}
                    title={otherMemberIds.length ? "Voice call the channel" : "No one else is in this channel yet"}
                    className="btn btn-secondary inline-flex items-center gap-2 px-2.5 disabled:cursor-not-allowed disabled:opacity-50 sm:px-4"
                    aria-label="Start voice call with channel"
                  >
                    <PhoneIcon className="h-5 w-5" />
                    <span className="hidden sm:inline">Call</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => startChannelCall("video")}
                    disabled={callDisabled}
                    title={otherMemberIds.length ? "Video call the channel" : "No one else is in this channel yet"}
                    className="btn btn-secondary inline-flex items-center gap-2 px-2.5 disabled:cursor-not-allowed disabled:opacity-50 sm:px-4"
                    aria-label="Start video call with channel"
                  >
                    <VideoCameraIcon className="h-5 w-5" />
                    <span className="hidden sm:inline">Video</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMembersOpen(true)}
                    className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-950"
                    aria-label="Channel members"
                    title="Members"
                  >
                    <UserGroupIcon className="h-5 w-5" />
                  </button>
                </div>
              </div>

              {chatError ? (
                <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm font-medium text-amber-900">{chatError}</div>
              ) : null}

              <div ref={scrollRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain pr-1">
                {hasOlder ? (
                  <div className="flex justify-center">
                    <button type="button" onClick={loadOlder} disabled={loadingOlder} className="btn btn-secondary px-3 py-1.5 text-sm disabled:opacity-50">
                      {loadingOlder ? "Loading..." : "Load earlier messages"}
                    </button>
                  </div>
                ) : null}
                {messages.length === 0 ? (
                  <div className="flex h-full min-h-64 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm font-medium text-slate-500">
                    {loadingMessages ? "Loading messages..." : "No messages yet. Say hello to the team."}
                  </div>
                ) : (
                  messages.map((message) =>
                    message.message_type === "system" ? (
                      <SystemNote key={message.id} message={message} />
                    ) : (
                      <ChatMessageBubble
                        key={message.id}
                        message={message}
                        ownMessage={message.sender_id === currentUserId}
                        currentUser={currentUser}
                        onReact={reactToMessage}
                        showReceipt={false}
                      />
                    )
                  )
                )}
              </div>

              <form onSubmit={sendText} className="mt-3 border-t border-slate-200 pt-3 sm:mt-5 sm:pt-4">
                <div className="flex items-stretch gap-1.5 sm:gap-2">
                  <input ref={imageInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleImageSelect} />
                  <button
                    type="button"
                    onClick={() => imageInputRef.current?.click()}
                    disabled={sending || recording}
                    className="btn btn-secondary inline-flex shrink-0 items-center justify-center px-2.5 disabled:cursor-not-allowed sm:px-3 disabled:opacity-50"
                    aria-label="Send image"
                  >
                    <PhotoIcon className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={recording ? stopRecording : startRecording}
                    disabled={sending}
                    className={`btn inline-flex shrink-0 items-center justify-center px-2.5 disabled:cursor-not-allowed sm:px-3 disabled:opacity-50 ${
                      recording ? "btn-danger" : "btn-secondary"
                    }`}
                    aria-label={recording ? "Stop recording" : "Record voice note"}
                  >
                    {recording ? <StopIcon className="h-5 w-5" /> : <MicrophoneIcon className="h-5 w-5" />}
                  </button>
                  <div className="relative flex">
                    <button
                      ref={emojiButtonRef}
                      type="button"
                      onClick={() => setEmojiOpen((open) => !open)}
                      disabled={sending || recording}
                      className="btn btn-secondary inline-flex shrink-0 items-center justify-center px-2.5 disabled:cursor-not-allowed sm:px-3 disabled:opacity-50"
                      aria-label="Add emoji"
                      aria-expanded={emojiOpen}
                    >
                      <FaceSmileIcon className="h-5 w-5" />
                    </button>
                    {emojiOpen ? <EmojiPicker anchorRef={emojiButtonRef} onSelect={insertEmoji} onClose={() => setEmojiOpen(false)} /> : null}
                  </div>
                  <input
                    ref={draftInputRef}
                    type="text"
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    placeholder={`Message ${activeChannel.name}`}
                    className="input min-w-0 flex-1"
                    disabled={sending || recording}
                    maxLength={4000}
                  />
                  <button
                    type="submit"
                    disabled={!draft.trim() || sending || recording}
                    className="btn btn-primary inline-flex shrink-0 items-center gap-2 px-3 disabled:cursor-not-allowed disabled:opacity-50 sm:px-4"
                  >
                    <PaperAirplaneIcon className="h-5 w-5" />
                    <span className="hidden sm:inline">{sending ? "Sending..." : "Send"}</span>
                  </button>
                </div>
                {recording ? <p className="mt-2 text-sm font-medium text-rose-600">Recording voice note... tap stop when done.</p> : null}
              </form>
            </>
          ) : (
            <div className="flex min-h-96 flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm font-medium text-slate-500">
              <UserGroupIcon className="mb-3 h-10 w-10 text-slate-400" />
              {activeId ? "Loading channel..." : "Select a channel, or create one to talk with your team"}
            </div>
          )}
        </section>
      </div>

      {picker === "create" ? (
        <GroupCallPicker
          title="New channel"
          confirmLabel="Create channel"
          maxSelectable={CHANNEL_MAX_MEMBERS - 1}
          excludeIds={[currentUserId]}
          requireSelection={false}
          confirmDisabled={!newName.trim()}
          busy={dialogBusy}
          errorMessage={dialogError}
          onClose={() => setPicker(null)}
          onConfirm={(ids) => createChannel(ids)}
          extra={
            <div className="mb-3 space-y-2">
              <input
                autoFocus
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                maxLength={80}
                placeholder="Channel name, e.g. Finance team"
                className="input w-full"
                aria-label="Channel name"
              />
              <input
                value={newDescription}
                onChange={(event) => setNewDescription(event.target.value)}
                maxLength={500}
                placeholder="What is it for? (optional)"
                className="input w-full"
                aria-label="Channel description"
              />
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Add people</p>
            </div>
          }
        />
      ) : null}

      {picker === "add" && channel ? (
        <GroupCallPicker
          title={`Add people to ${channel.name}`}
          confirmLabel="Add"
          maxSelectable={Math.max(0, CHANNEL_MAX_MEMBERS - channel.member_count)}
          excludeIds={[currentUserId, ...(channel.members || []).map((member) => member.user_id)]}
          busy={dialogBusy}
          errorMessage={dialogError}
          onClose={() => {
            setPicker(null);
            setMembersOpen(true);
          }}
          onConfirm={(ids) => addPeople(ids)}
        />
      ) : null}

      {picker === "call" ? (
        <GroupCallPicker
          title={`Call members of ${activeChannel?.name || "the channel"}`}
          confirmLabel="Start call"
          showCallType
          maxSelectable={GROUP_CALL_MAX - 1}
          onlyIds={otherMemberIds}
          onClose={() => setPicker(null)}
          onConfirm={(ids, type) => {
            setPicker(null);
            startGroupCall(ids, type);
          }}
        />
      ) : null}

      {membersOpen && channel && !picker ? (
        <MembersDialog
          channel={channel}
          currentUserId={currentUserId}
          busy={dialogBusy}
          error={dialogError}
          onClose={() => {
            setMembersOpen(false);
            setDialogError("");
          }}
          onAdd={() => {
            setDialogError("");
            setMembersOpen(false);
            setPicker("add");
          }}
          onRemove={removeMember}
          onLeave={leaveChannel}
          onSave={saveDetails}
        />
      ) : null}
    </>
  );
}
