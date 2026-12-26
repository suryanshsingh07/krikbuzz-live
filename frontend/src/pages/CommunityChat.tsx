import {
  Copy,
  Globe,
  Hash,
  Link2,
  Lock,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  Unlock,
  UserMinus,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '../components/Button.tsx';
import { useToast } from '../components/Toast.tsx';
import { ApiError, apiDelete, apiGet, apiPatch, apiPost } from '../lib/api.ts';
import type { AuthUser } from '../lib/auth.ts';

export interface ChatGroup {
  id: string;
  code: string;
  name: string;
  createdBy: string | null;
  onlyAdminsSend: boolean;
  myRole?: 'admin' | 'member' | null;
  createdAt: string;
}

interface ChatGroupMember {
  userId: string;
  userName: string;
  role: 'admin' | 'member';
  joinedAt: string;
}

interface CommunityMessage {
  id: string;
  roomKey: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
}

interface Props {
  user: AuthUser | null;
  onNavigate: (path: string) => void;
}

function formatClock(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function CommunityChat({ user, onNavigate }: Props) {
  const initialCode = new URLSearchParams(window.location.search).get('code')?.trim().toUpperCase() || '';
  const [mode, setMode] = useState<'global' | 'group'>(initialCode ? 'group' : 'global');
  const [activeGroup, setActiveGroup] = useState<ChatGroup | null>(null);
  const [myGroups, setMyGroups] = useState<ChatGroup[]>([]);
  const [members, setMembers] = useState<ChatGroupMember[]>([]);
  const [membersOpen, setMembersOpen] = useState(false);
  const [messages, setMessages] = useState<CommunityMessage[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  const [newGroupName, setNewGroupName] = useState('');
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [joinCode, setJoinCode] = useState(initialCode);
  const [joining, setJoining] = useState(false);

  const listRef = useRef<HTMLOListElement | null>(null);
  const { showToast } = useToast();

  const isGroupAdmin =
    Boolean(user && activeGroup) &&
    (activeGroup!.myRole === 'admin' || activeGroup!.createdBy === user!.id);

  const loadMyGroups = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiGet<{ groups: ChatGroup[] }>('/api/chat/groups');
      setMyGroups(res.groups);
    } catch {
      // Ignore transient errors.
    }
  }, [user]);

  const loadMembers = useCallback(
    async (code: string) => {
      if (!user) return;
      try {
        const res = await apiGet<{ members: ChatGroupMember[] }>(
          `/api/chat/groups/${encodeURIComponent(code)}/members`
        );
        setMembers(res.members);
      } catch {
        // Ignore transient errors.
      }
    },
    [user]
  );

  const loadRoom = useCallback(async () => {
    try {
      if (mode === 'global') {
        const res = await apiGet<{ messages: CommunityMessage[] }>('/api/chat/global');
        setMessages(res.messages);
      } else if (activeGroup) {
        const res = await apiGet<{ group: ChatGroup; messages: CommunityMessage[] }>(
          `/api/chat/groups/${encodeURIComponent(activeGroup.code)}`
        );
        setActiveGroup(res.group);
        setMessages(res.messages);
      }
    } catch (err) {
      if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
        showToast(err.message, 'error');
        setActiveGroup(null);
        setMode('global');
        void loadMyGroups();
      }
    }
  }, [activeGroup, loadMyGroups, mode, showToast]);

  const joinByCode = useCallback(
    async (rawCode: string, announce = true) => {
      const code = rawCode.trim().toUpperCase();
      if (!code) return;
      setJoining(true);
      try {
        const res = await apiGet<{ group: ChatGroup; messages: CommunityMessage[] }>(
          `/api/chat/groups/${encodeURIComponent(code)}`
        );
        setActiveGroup(res.group);
        setMessages(res.messages);
        setMode('group');
        setMembersOpen(false);
        window.history.replaceState({}, '', `/chat?code=${encodeURIComponent(res.group.code)}`);
        void loadMyGroups();
        void loadMembers(res.group.code);
        if (announce) showToast(`Joined group "${res.group.name}".`, 'success', 2800);
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : 'Group not found.', 'error');
      } finally {
        setJoining(false);
      }
    },
    [loadMembers, loadMyGroups, showToast]
  );

  useEffect(() => {
    void loadMyGroups();
  }, [loadMyGroups]);

  useEffect(() => {
    if (initialCode) {
      void joinByCode(initialCode, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void loadRoom();
    const timer = window.setInterval(() => {
      void loadRoom();
    }, 2500);
    return () => window.clearInterval(timer);
  }, [loadRoom]);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length, activeGroup?.code, mode]);

  async function handleCreateGroup(e: FormEvent) {
    e.preventDefault();
    if (!user) {
      onNavigate('/login');
      return;
    }
    if (newGroupName.trim().length < 2) return;
    setCreatingGroup(true);
    try {
      const res = await apiPost<{ group: ChatGroup }>('/api/chat/groups', {
        name: newGroupName.trim(),
      });
      setNewGroupName('');
      setActiveGroup(res.group);
      setMessages([]);
      setMode('group');
      setMembersOpen(false);
      window.history.replaceState({}, '', `/chat?code=${encodeURIComponent(res.group.code)}`);
      void loadMyGroups();
      void loadMembers(res.group.code);
      showToast(`Group created! Code: ${res.group.code}`, 'success', 4000);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not create group.', 'error');
    } finally {
      setCreatingGroup(false);
    }
  }

  async function handleSend(e: FormEvent) {
    e.preventDefault();
    if (!user) {
      onNavigate('/login');
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;
    if (mode === 'group' && !activeGroup) return;

    setSending(true);
    try {
      const endpoint =
        mode === 'global'
          ? '/api/chat/global'
          : `/api/chat/groups/${encodeURIComponent(activeGroup!.code)}/messages`;
      const res = await apiPost<{ message: CommunityMessage }>(endpoint, { text: trimmed });
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
      setText('');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not send message.', 'error');
    } finally {
      setSending(false);
    }
  }

  async function handleToggleOnlyAdmins() {
    if (!activeGroup || !isGroupAdmin) return;
    try {
      const res = await apiPatch<{ group: ChatGroup }>(
        `/api/chat/groups/${encodeURIComponent(activeGroup.code)}`,
        { onlyAdminsSend: !activeGroup.onlyAdminsSend }
      );
      setActiveGroup(res.group);
      showToast(
        res.group.onlyAdminsSend ? 'Only admins can send messages.' : 'All members can send messages.',
        'success',
        2600
      );
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not update group setting.', 'error');
    }
  }

  async function handleDeleteGroup() {
    if (!activeGroup || !isGroupAdmin) return;
    const confirmed = window.confirm(
      `Delete group "${activeGroup.name}" and all its messages permanently?`
    );
    if (!confirmed) return;
    try {
      await apiDelete(`/api/chat/groups/${encodeURIComponent(activeGroup.code)}`);
      showToast(`Group "${activeGroup.name}" deleted.`, 'success', 3000);
      setActiveGroup(null);
      setMembers([]);
      setMembersOpen(false);
      setMode('global');
      window.history.replaceState({}, '', '/chat');
      void loadMyGroups();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not delete group.', 'error');
    }
  }

  async function handleToggleMemberRole(member: ChatGroupMember) {
    if (!activeGroup || !isGroupAdmin) return;
    const nextRole = member.role === 'admin' ? 'member' : 'admin';
    try {
      await apiPatch(
        `/api/chat/groups/${encodeURIComponent(activeGroup.code)}/members/${encodeURIComponent(member.userId)}`,
        { role: nextRole }
      );
      showToast(`${member.userName} is now ${nextRole}.`, 'success', 2400);
      void loadMembers(activeGroup.code);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not change role.', 'error');
    }
  }

  async function handleRemoveMember(member: ChatGroupMember) {
    if (!activeGroup || !isGroupAdmin) return;
    try {
      await apiDelete(
        `/api/chat/groups/${encodeURIComponent(activeGroup.code)}/members/${encodeURIComponent(member.userId)}`
      );
      showToast(`Removed ${member.userName} from the group.`, 'success', 2600);
      void loadMembers(activeGroup.code);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not remove member.', 'error');
    }
  }

  function copyCode() {
    if (!activeGroup) return;
    void navigator.clipboard.writeText(activeGroup.code);
    showToast(`Copied code: ${activeGroup.code}`, 'success', 2500);
  }

  function copyLink() {
    if (!activeGroup) return;
    const url = `${window.location.origin}/chat?code=${encodeURIComponent(activeGroup.code)}`;
    void navigator.clipboard.writeText(url);
    showToast('Shareable group link copied!', 'success', 2500);
  }

  return (
    <main className="page community-page">
      <div className="community-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Users size={22} color="#0F4D3A" />
          <h1 className="brand" style={{ fontSize: '1.8rem' }}>Fan Chat & Groups</h1>
        </div>
        <div className="chip-row" style={{ marginBottom: 0 }}>
          <Button
            size="sm"
            variant={mode === 'global' ? 'primary' : 'default'}
            onClick={() => {
              setMode('global');
              setMembersOpen(false);
              window.history.replaceState({}, '', '/chat');
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Globe size={15} /> Global Chat
            </span>
          </Button>
          {activeGroup && (
            <Button
              size="sm"
              variant={mode === 'group' ? 'primary' : 'default'}
              onClick={() => setMode('group')}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Hash size={15} /> {activeGroup.name}
              </span>
            </Button>
          )}
        </div>
      </div>

      <div className="community-grid">
        <aside className="community-side">
          <div className="profile-card" style={{ marginBottom: 14 }}>
            <h2 className="section-title">Join by Code</h2>
            <form
              className="auth-stack"
              onSubmit={(e) => {
                e.preventDefault();
                void joinByCode(joinCode);
              }}
            >
              <input
                className="auth-input num"
                style={{ textTransform: 'uppercase', letterSpacing: '0.1em' }}
                placeholder="Enter 6-char code"
                maxLength={12}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              />
              <Button type="submit" loading={joining} disabled={!joinCode.trim()}>
                Join Group
              </Button>
            </form>
          </div>

          <div className="profile-card" style={{ marginBottom: 14 }}>
            <h2 className="section-title">Create Friends Group</h2>
            <form className="auth-stack" onSubmit={(e) => void handleCreateGroup(e)}>
              <input
                className="auth-input"
                placeholder="e.g. Sunday XI Squad"
                maxLength={60}
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
              />
              <Button type="submit" variant="primary" loading={creatingGroup}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Plus size={15} /> Create & Get Link
                </span>
              </Button>
            </form>
          </div>

          {myGroups.length > 0 && (
            <div className="profile-card">
              <h2 className="section-title">Your Groups</h2>
              <div className="auth-stack" style={{ gap: 6 }}>
                {myGroups.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    className={`sidebar-link ${mode === 'group' && activeGroup?.code === g.code ? 'active' : ''}`}
                    style={{ border: '1px solid var(--border)', justifyContent: 'space-between' }}
                    onClick={() => void joinByCode(g.code, false)}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {g.name}
                    </span>
                    <span className="num" style={{ fontSize: '0.78rem', opacity: 0.8 }}>
                      {g.code}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>

        <section className="ask-shell ask-shell-full" aria-label="Chat room">
          <div className="ask-header">
            <div>
              <h2 className="section-title" style={{ marginBottom: 2, borderBottom: 'none', paddingBottom: 0 }}>
                {mode === 'global' ? 'Global Live Chat' : activeGroup?.name ?? 'Private Group'}
              </h2>
              <p className="panel-note" style={{ margin: 0, fontSize: '0.8rem' }}>
                {mode === 'global'
                  ? 'Chat live with all Krikbuzz fans worldwide.'
                  : activeGroup
                    ? `Code: ${activeGroup.code}${activeGroup.onlyAdminsSend ? ' · Admins only' : ''}`
                    : 'Create or join a group using a code.'}
              </p>
            </div>
            {mode === 'group' && activeGroup && (
              <div className="ask-header-actions" style={{ flexWrap: 'wrap' }}>
                <Button size="sm" onClick={copyCode}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Copy size={13} /> {activeGroup.code}
                  </span>
                </Button>
                <Button size="sm" variant="primary" onClick={copyLink}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Link2 size={13} /> Link
                  </span>
                </Button>
                {user && (
                  <Button
                    size="sm"
                    onClick={() => {
                      const next = !membersOpen;
                      setMembersOpen(next);
                      if (next) void loadMembers(activeGroup.code);
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Users size={13} /> Members
                    </span>
                  </Button>
                )}
                {isGroupAdmin && (
                  <>
                    <Button
                      size="sm"
                      onClick={() => void handleToggleOnlyAdmins()}
                      title="Toggle admin-only messages"
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        {activeGroup.onlyAdminsSend ? <Unlock size={13} /> : <Lock size={13} />}
                        <span>{activeGroup.onlyAdminsSend ? 'Unlock' : 'Admin Only'}</span>
                      </span>
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => void handleDeleteGroup()}
                      title="Delete group"
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <Trash2 size={13} /> Delete
                      </span>
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Overlay members & admin panel */}
          {membersOpen && mode === 'group' && activeGroup && (
            <>
              <div
                className="ask-history-backdrop"
                onClick={() => setMembersOpen(false)}
                aria-hidden="true"
              />
              <div className="ask-history-panel" role="region" aria-label="Group members">
                <strong style={{ display: 'block', marginBottom: 8, fontSize: '0.88rem' }}>
                  Members ({members.length})
                </strong>
                {members.length === 0 ? (
                  <p className="empty-note" style={{ margin: 0 }}>No members yet.</p>
                ) : (
                  <ul className="ask-history-list">
                    {members.map((m) => {
                      const isCreator = m.userId === activeGroup.createdBy;
                      return (
                        <li key={m.userId} className="ask-history-item">
                          <div className="ask-history-select">
                            <strong>
                              {m.userName}{' '}
                              <span
                                className={`role-pill ${m.role === 'admin' ? 'role-admin' : ''}`}
                                style={{ marginLeft: 4 }}
                              >
                                {isCreator ? 'owner' : m.role}
                              </span>
                            </strong>
                          </div>
                          {isGroupAdmin && !isCreator && (
                            <div style={{ display: 'flex', gap: 4 }}>
                              <button
                                type="button"
                                className="toast-close"
                                title={m.role === 'admin' ? 'Dismiss admin' : 'Make admin'}
                                onClick={() => void handleToggleMemberRole(m)}
                              >
                                <ShieldCheck size={15} />
                              </button>
                              <button
                                type="button"
                                className="toast-close"
                                style={{ color: 'var(--wicket)' }}
                                title="Remove member"
                                onClick={() => void handleRemoveMember(m)}
                              >
                                <UserMinus size={15} />
                              </button>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </>
          )}

          <ol className="ask-messages chat-list" ref={listRef} style={{ maxHeight: 'none', margin: 0, borderBottom: 'none' }}>
            {messages.length === 0 ? (
              <li className="empty-note">
                {mode === 'global'
                  ? 'No global messages yet. Say hello!'
                  : 'No messages in this group yet. Share the code or link with friends!'}
              </li>
            ) : (
              messages.map((msg) => {
                const mine = user && msg.userId === user.id;
                return (
                  <li key={msg.id} className={`ask-bubble ${mine ? 'ask-bubble-user' : 'ask-bubble-assistant'}`}>
                    <span className="ask-bubble-meta">
                      {msg.userName} · {formatClock(msg.createdAt)}
                    </span>
                    <p className="ask-bubble-text">{msg.text}</p>
                  </li>
                );
              })
            )}
          </ol>

          <div className="ask-composer">
            <form className="chat-form" onSubmit={(e) => void handleSend(e)}>
              <input
                className="field"
                type="text"
                maxLength={300}
                placeholder={
                  !user
                    ? 'Sign in to send messages'
                    : mode === 'group' && activeGroup?.onlyAdminsSend && !isGroupAdmin
                      ? 'Only group admins can send messages'
                      : 'Write a message...'
                }
                value={text}
                onChange={(e) => setText(e.target.value)}
                disabled={
                  sending ||
                  (mode === 'group' && Boolean(activeGroup?.onlyAdminsSend) && !isGroupAdmin)
                }
              />
              <button
                type="submit"
                className="btn btn-primary"
                disabled={
                  sending ||
                  (Boolean(user) && !text.trim()) ||
                  (mode === 'group' && Boolean(activeGroup?.onlyAdminsSend) && !isGroupAdmin)
                }
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Send size={15} />
                  <span>{sending ? '...' : 'Send'}</span>
                </span>
              </button>
            </form>
          </div>
        </section>
      </div>
    </main>
  );
}
