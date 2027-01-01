import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Hash,
  Lock,
  MessageSquare,
  Mic,
  MicOff,
  Palette,
  Phone,
  PhoneOff,
  Plus,
  Radio,
  Send,
  Shield,
  UserCheck,
  UserPlus,
  Users,
  Video,
  VideoOff,
  Volume2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, ApiError } from '../lib/api';
import { formatDateTime } from '../lib/constants';
import type {
  ChannelItem,
  ChatMessageItem,
  DirectMessageItem,
  FriendRecord,
  RoleSummary,
  RoomStateItem,
} from '../types';
import { Avatar } from './Avatar';
import { RoleTag } from './RoleTag';
import { VerifyGate } from './VerifyGate';

interface DirectoryMemberLite {
  id: number;
  username: string;
  displayName: string;
  discordUsername: string;
  avatarUrl: string;
  roles: RoleSummary[];
  isPrimaryOwner: boolean;
}

interface CommunityHubProps {
  members: DirectoryMemberLite[];
  onOpenFanArt?: () => void;
}

type ActiveView =
  | { kind: 'channel'; channel: string }
  | { kind: 'dm'; userId: number; displayName: string; username: string; avatarUrl: string };

interface IncomingCall {
  fromUserId: number;
  fromUsername: string;
  fromDisplayName: string;
  fromAvatarUrl: string;
  mode: 'audio' | 'video';
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }],
};

function VideoTile({
  stream,
  label,
  muted,
}: {
  stream: MediaStream | null;
  label: string;
  muted?: boolean;
}) {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    if (ref.current) {
      ref.current.srcObject = stream;
    }
  }, [stream]);

  return (
    <div className="relative aspect-video rounded-xl overflow-hidden bg-[#09070D] border border-[#2f2441] flex items-center justify-center">
      {stream && stream.getVideoTracks().length > 0 ? (
        <video
          ref={ref}
          autoPlay
          playsInline
          muted={muted}
          className="w-full h-full object-cover"
        />
      ) : (
        <>
          <video ref={ref} autoPlay playsInline muted={muted} className="hidden" />
          <div className="flex flex-col items-center gap-2 text-[#847798]">
            <Volume2 className="w-7 h-7 text-[#C084FC]" />
            <span className="text-xs">{stream ? 'Voice connected' : 'No media'}</span>
          </div>
        </>
      )}
      <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-black/70 text-[11px] font-medium text-[#F3EEF9]">
        {label}
      </div>
    </div>
  );
}

export function CommunityHub({ members, onOpenFanArt }: CommunityHubProps) {
  const { user, notify, refreshAuth } = useApp();
  const hasStaffAccess = Boolean(user?.isPrimaryOwner || user?.isOwner || user?.roles?.some((role) => ['admin', 'moderator'].includes(role.slug.toLowerCase())));

  const [wsConnected, setWsConnected] = useState(false);
  const [onlineIds, setOnlineIds] = useState<number[]>([]);
  const [textChannels, setTextChannels] = useState<ChannelItem[]>([
    { id: 1, slug: 'general', name: 'general', type: 'text', description: '', modOnly: false, ownerOnlyOpen: false, isOpen: true, isSystem: true, sortOrder: 10 },
    { id: 2, slug: 'fan-art', name: 'fan-art', type: 'text', description: '', modOnly: false, ownerOnlyOpen: false, isOpen: true, isSystem: true, sortOrder: 20 },
    { id: 6, slug: 'announcement', name: 'announcement', type: 'text', description: 'Official announcements from Malt and the staff team.', modOnly: false, ownerOnlyOpen: false, isOpen: true, isSystem: true, sortOrder: 30 },
    ...(hasStaffAccess
      ? [
          { id: 3, slug: 'mod-chat', name: 'mod-chat', type: 'text' as const, description: '', modOnly: true, ownerOnlyOpen: false, isOpen: true, isSystem: true, sortOrder: 90 },
          { id: 4, slug: 'mod-rules', name: 'Moderator Rules', type: 'text' as const, description: 'Read the moderator rules and staff expectations.', modOnly: true, ownerOnlyOpen: false, isOpen: true, isSystem: true, sortOrder: 91 },
          { id: 5, slug: 'important-meetings', name: 'Important Meetings', type: 'text' as const, description: 'Private text chat for important staff meetings.', modOnly: true, ownerOnlyOpen: false, isOpen: true, isSystem: true, sortOrder: 92 },
        ]
      : []),
  ]);
  const [rooms, setRooms] = useState<RoomStateItem[]>([
    {
      roomKey: 'general',
      name: 'General',
      isOpen: true,
      modOnly: false,
      ownerOnlyOpen: false,
      openedBy: null,
      openedByName: '',
      updatedAt: '',
      participants: [],
    },
    {
      roomKey: 'event_stage',
      name: 'Event Stage',
      isOpen: false,
      modOnly: false,
      ownerOnlyOpen: true,
      openedBy: null,
      openedByName: '',
      updatedAt: '',
      participants: [],
    },
    ...(hasStaffAccess
      ? [
          {
            roomKey: 'mod_room',
              name: 'Mod Room',
              isOpen: true,
              modOnly: true,
              ownerOnlyOpen: false,
              openedBy: null,
              openedByName: '',
              updatedAt: '',
              participants: [],
            },
            {
              roomKey: 'important-meetings',
              name: 'Important Meetings Call',
              description: 'Audio-only group call for staff.',
              isOpen: true,
              modOnly: true,
              ownerOnlyOpen: false,
              openedBy: null,
              openedByName: '',
              updatedAt: '',
              participants: [],
            },
        ]
      : []),
  ]);

  // Quick-add channel modal for Owners (Malt & Alan)
  const [showAddChannel, setShowAddChannel] = useState(false);
  const [newChName, setNewChName] = useState('');
  const [newChType, setNewChType] = useState<'text' | 'voice'>('text');
  const [newChDesc, setNewChDesc] = useState('');
  const [newChModOnly, setNewChModOnly] = useState(false);
  const [newChStage, setNewChStage] = useState(false);
  const [creatingCh, setCreatingCh] = useState(false);

  const [view, setView] = useState<ActiveView>({ kind: 'channel', channel: 'general' });
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [dmMessages, setDmMessages] = useState<DirectMessageItem[]>([]);
  const [draft, setDraft] = useState('');

  // Friends
  const [friends, setFriends] = useState<FriendRecord[]>([]);
  const [incomingReq, setIncomingReq] = useState<FriendRecord[]>([]);
  const [outgoingReq, setOutgoingReq] = useState<FriendRecord[]>([]);

  // Member popover for friend requests / DM / call
  const [selectedMember, setSelectedMember] = useState<DirectoryMemberLite | null>(null);

  // Voice Room WebRTC state
  const [joinedRoom, setJoinedRoom] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [peerStreams, setPeerStreams] = useState<Record<number, MediaStream>>({});

  // 1-on-1 Call WebRTC state
  const [incomingCall, setIncomingCall] = useState<IncomingCall | null>(null);
  const [activeCall, setActiveCall] = useState<{
    peerId: number;
    peerName: string;
    mode: 'audio' | 'video';
    status: 'calling' | 'connected';
  } | null>(null);
  const [callLocalStream, setCallLocalStream] = useState<MediaStream | null>(null);
  const [callRemoteStream, setCallRemoteStream] = useState<MediaStream | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const joinedRoomRef = useRef(joinedRoom);
  const localStreamRef = useRef<MediaStream | null>(null);
  const roomPeersRef = useRef<Map<number, RTCPeerConnection>>(new Map());
  const callPcRef = useRef<RTCPeerConnection | null>(null);
  const callStreamRef = useRef<MediaStream | null>(null);
  const activeCallRef = useRef(activeCall);
  const viewRef = useRef(view);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    joinedRoomRef.current = joinedRoom;
  }, [joinedRoom]);
  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  const loadFriends = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<{
        accepted: FriendRecord[];
        incoming: FriendRecord[];
        outgoing: FriendRecord[];
      }>('/api/friends');
      setFriends(res.accepted);
      setIncomingReq(res.incoming);
      setOutgoingReq(res.outgoing);
    } catch {
      // ignore quietly on first load
    }
  }, [user]);

  const loadChannelMessages = useCallback(
    async (channel: string) => {
      if (!user?.isVerified) return;
      try {
        const res = await apiFetch<{ messages: ChatMessageItem[] }>(`/api/chat/${channel}/messages`);
        setMessages(res.messages);
      } catch (err) {
        notify(err instanceof ApiError ? err.message : 'Could not load chat messages.', 'error');
      }
    },
    [user?.isVerified, notify]
  );

  const loadDmMessages = useCallback(
    async (otherUserId: number) => {
      try {
        const res = await apiFetch<{ messages: DirectMessageItem[] }>(`/api/dm/${otherUserId}`);
        setDmMessages(res.messages);
      } catch (err) {
        notify(err instanceof ApiError ? err.message : 'Could not load direct messages.', 'error');
      }
    },
    [notify]
  );

  useEffect(() => {
    loadFriends();
  }, [loadFriends]);

  useEffect(() => {
    if (!user?.isVerified) return;
    if (view.kind === 'channel') {
      loadChannelMessages(view.channel);
    } else {
      loadDmMessages(view.userId);
    }
  }, [view, user?.isVerified, loadChannelMessages, loadDmMessages]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, dmMessages]);

  // --- Room WebRTC helpers ---
  const cleanupRoomPeers = useCallback(() => {
    for (const pc of roomPeersRef.current.values()) {
      pc.close();
    }
    roomPeersRef.current.clear();
    setPeerStreams({});
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    setLocalStream(null);
  }, []);

  const createRoomPc = useCallback(
    (peerId: number): RTCPeerConnection => {
      const existing = roomPeersRef.current.get(peerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getTracks()) {
          pc.addTrack(track, localStreamRef.current);
        }
      }
      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          sendWs({ type: 'room:rtc-ice', targetUserId: peerId, payload: ev.candidate });
        }
      };
      pc.ontrack = (ev) => {
        const stream = ev.streams[0];
        if (stream) {
          setPeerStreams((prev) => ({ ...prev, [peerId]: stream }));
        }
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          setPeerStreams((prev) => {
            const copy = { ...prev };
            delete copy[peerId];
            return copy;
          });
        }
      };
      roomPeersRef.current.set(peerId, pc);
      return pc;
    },
    [sendWs]
  );

  // --- 1-on-1 Call WebRTC helpers ---
  const cleanupCall = useCallback(() => {
    if (callPcRef.current) {
      callPcRef.current.close();
      callPcRef.current = null;
    }
    if (callStreamRef.current) {
      callStreamRef.current.getTracks().forEach((t) => t.stop());
      callStreamRef.current = null;
    }
    setCallLocalStream(null);
    setCallRemoteStream(null);
    setActiveCall(null);
  }, []);

  const createCallPc = useCallback(
    (peerId: number): RTCPeerConnection => {
      if (callPcRef.current) callPcRef.current.close();
      const pc = new RTCPeerConnection(RTC_CONFIG);
      if (callStreamRef.current) {
        for (const track of callStreamRef.current.getTracks()) {
          pc.addTrack(track, callStreamRef.current);
        }
      }
      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          sendWs({ type: 'call:rtc-ice', targetUserId: peerId, payload: ev.candidate });
        }
      };
      pc.ontrack = (ev) => {
        if (ev.streams[0]) setCallRemoteStream(ev.streams[0]);
      };
      callPcRef.current = pc;
      return pc;
    },
    [sendWs]
  );

  // --- WebSocket connection ---
  useEffect(() => {
    if (!user) return;
    let alive = true;
    let retryTimer: number | null = null;
    let pingTimer: number | null = null;

    const connect = () => {
      if (!alive) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!alive) return;
        setWsConnected(true);
        pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25000);
      };

      ws.onmessage = async (event) => {
        let data: Record<string, any>;
        try {
          data = JSON.parse(event.data);
        } catch {
          return;
        }

        if (data.type === 'connected') {
          if (Array.isArray(data.onlineUserIds)) setOnlineIds(data.onlineUserIds);
          if (Array.isArray(data.textChannels)) setTextChannels(data.textChannels);
          if (Array.isArray(data.rooms)) setRooms(data.rooms);
          return;
        }
        if (data.type === 'channels:update') {
          if (Array.isArray(data.textChannels)) setTextChannels(data.textChannels);
          if (Array.isArray(data.rooms)) setRooms(data.rooms);
          return;
        }
        if (data.type === 'presence:update') {
          setOnlineIds(data.onlineUserIds || []);
          return;
        }
        if (data.type === 'rooms:state') {
          setRooms(data.rooms || []);
          return;
        }
        if (data.type === 'friends:update') {
          loadFriends();
          return;
        }
        if (data.type === 'chat:mention') {
          notify(`Mentioned in #${data.channel} by ${data.from}: ${data.preview}`, 'info');
          return;
        }
        if (data.type === 'chat:message') {
          const msg = data.message as ChatMessageItem;
          if (viewRef.current.kind === 'channel' && viewRef.current.channel === msg.channel) {
            setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
          }
          return;
        }
        if (data.type === 'dm:message') {
          const msg = data.message as DirectMessageItem;
          if (
            viewRef.current.kind === 'dm' &&
            (msg.senderId === viewRef.current.userId || msg.recipientId === viewRef.current.userId)
          ) {
            setDmMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
          }
          return;
        }
        if (data.type === 'error') {
          notify(data.error || 'Action blocked.', 'error');
          return;
        }
        if (data.type === 'moderation:notice') {
          notify(`[${data.action}] ${data.reason}`, 'error');
          refreshAuth();
          return;
        }
        if (data.type === 'system:kicked') {
          notify(data.reason || 'Disconnected by moderation.', 'error');
          cleanupRoomPeers();
          setJoinedRoom(null);
          cleanupCall();
          refreshAuth();
          return;
        }
        if (data.type === 'room:stage-closed') {
          notify(`Event Stage was closed by ${data.by}.`, 'info');
          cleanupRoomPeers();
          setJoinedRoom(null);
          return;
        }
        if (data.type === 'room:access-revoked') {
          notify('Your staff role no longer grants access to this voice room.', 'error');
          cleanupRoomPeers();
          setJoinedRoom(null);
          return;
        }
        if (data.type === 'room:joined') {
          const peers: number[] = data.peerIds || [];
          for (const pid of peers) {
            const pc = createRoomPc(pid);
            try {
              const offer = await pc.createOffer();
              await pc.setLocalDescription(offer);
              sendWs({ type: 'room:rtc-offer', targetUserId: pid, payload: offer });
            } catch {
              // ignore offer error
            }
          }
          return;
        }
        if (data.type === 'room:peer-left') {
          const pid = Number(data.userId);
          const pc = roomPeersRef.current.get(pid);
          if (pc) {
            pc.close();
            roomPeersRef.current.delete(pid);
          }
          setPeerStreams((prev) => {
            const copy = { ...prev };
            delete copy[pid];
            return copy;
          });
          return;
        }
        if (data.type === 'room:rtc-offer') {
          const pid = Number(data.fromUserId);
          const pc = createRoomPc(pid);
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(data.payload));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            sendWs({ type: 'room:rtc-answer', targetUserId: pid, payload: answer });
          } catch {
            // ignore
          }
          return;
        }
        if (data.type === 'room:rtc-answer') {
          const pid = Number(data.fromUserId);
          const pc = roomPeersRef.current.get(pid);
          if (pc) {
            try {
              await pc.setRemoteDescription(new RTCSessionDescription(data.payload));
            } catch {
              // ignore
            }
          }
          return;
        }
        if (data.type === 'room:rtc-ice') {
          const pid = Number(data.fromUserId);
          const pc = roomPeersRef.current.get(pid);
          if (pc && data.payload) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(data.payload));
            } catch {
              // ignore
            }
          }
          return;
        }
        if (data.type === 'call:invite') {
          setIncomingCall({
            fromUserId: data.fromUserId,
            fromUsername: data.fromUsername,
            fromDisplayName: data.fromDisplayName,
            fromAvatarUrl: data.fromAvatarUrl,
            mode: data.mode === 'video' ? 'video' : 'audio',
          });
          return;
        }
        if (data.type === 'call:offline') {
          notify('That friend is currently offline.', 'info');
          cleanupCall();
          return;
        }
        if (data.type === 'call:decline') {
          notify('Call was declined.', 'info');
          cleanupCall();
          return;
        }
        if (data.type === 'call:hangup') {
          notify('Call ended.', 'info');
          cleanupCall();
          return;
        }
        if (data.type === 'call:accept') {
          const curr = activeCallRef.current;
          if (!curr) return;
          setActiveCall({ ...curr, status: 'connected' });
          const pc = createCallPc(curr.peerId);
          try {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            sendWs({ type: 'call:rtc-offer', targetUserId: curr.peerId, payload: offer });
          } catch {
            // ignore
          }
          return;
        }
        if (data.type === 'call:rtc-offer') {
          const pid = Number(data.fromUserId);
          const pc = createCallPc(pid);
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(data.payload));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            sendWs({ type: 'call:rtc-answer', targetUserId: pid, payload: answer });
          } catch {
            // ignore
          }
          return;
        }
        if (data.type === 'call:rtc-answer') {
          if (callPcRef.current) {
            try {
              await callPcRef.current.setRemoteDescription(new RTCSessionDescription(data.payload));
            } catch {
              // ignore
            }
          }
          return;
        }
        if (data.type === 'call:rtc-ice') {
          if (callPcRef.current && data.payload) {
            try {
              await callPcRef.current.addIceCandidate(new RTCIceCandidate(data.payload));
            } catch {
              // ignore
            }
          }
        }
      };

      ws.onclose = () => {
        if (pingTimer) window.clearInterval(pingTimer);
        setWsConnected(false);
        if (alive) {
          retryTimer = window.setTimeout(connect, 2500);
        }
      };
    };

    connect();
    return () => {
      alive = false;
      if (pingTimer) window.clearInterval(pingTimer);
      if (retryTimer) window.clearTimeout(retryTimer);
      cleanupRoomPeers();
      cleanupCall();
      wsRef.current?.close();
    };
  }, [user, loadFriends, notify, refreshAuth, createRoomPc, createCallPc, cleanupRoomPeers, cleanupCall, sendWs]);

  // --- Verification gate before chatting ---
  if (user && !user.isVerified) {
    return (
      <VerifyGate
        onVerified={() => {
          loadChannelMessages('general');
        }}
      />
    );
  }

  const joinRoom = async (roomKey: string) => {
    const room = rooms.find((r) => r.roomKey === roomKey);
    const isStage = Boolean(room?.ownerOnlyOpen || roomKey === 'event_stage');
    if (room && isStage && !room.isOpen && !user?.isOwner) {
      notify(`${room.name} is closed. Alan or Malt must open it first.`, 'info');
      return;
    }
    cleanupRoomPeers();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      localStreamRef.current = stream;
      setLocalStream(stream);
      setMuted(false);
      setCameraOn(false);
    } catch {
      notify('Joined in listen-only mode (microphone unavailable or blocked).', 'info');
    }
    setJoinedRoom(roomKey);
    sendWs({ type: 'room:join', roomKey, muted: false, cameraOn: false });
  };

  const leaveRoom = () => {
    sendWs({ type: 'room:leave' });
    cleanupRoomPeers();
    setJoinedRoom(null);
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => (t.enabled = !next));
    }
    sendWs({ type: 'room:media-state', muted: next });
  };

  const toggleCamera = async () => {
    if (!joinedRoomRef.current) return;
    if (cameraOn) {
      if (localStreamRef.current) {
        localStreamRef.current.getVideoTracks().forEach((t) => {
          t.stop();
          localStreamRef.current?.removeTrack(t);
        });
        setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
      }
      setCameraOn(false);
      sendWs({ type: 'room:media-state', cameraOn: false });
    } else {
      try {
        const cam = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        const vTrack = cam.getVideoTracks()[0];
        if (!localStreamRef.current) {
          localStreamRef.current = new MediaStream([vTrack]);
        } else {
          localStreamRef.current.addTrack(vTrack);
        }
        setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
        for (const pc of roomPeersRef.current.values()) {
          pc.addTrack(vTrack, localStreamRef.current);
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          // renegotiate by matching peer id
          for (const [uid, mappedPc] of roomPeersRef.current.entries()) {
            if (mappedPc === pc) {
              sendWs({ type: 'room:rtc-offer', targetUserId: uid, payload: offer });
            }
          }
        }
        setCameraOn(true);
        sendWs({ type: 'room:media-state', cameraOn: true });
      } catch {
        notify('Camera permission denied or unavailable.', 'error');
      }
    }
  };

  const toggleRoomOpen = (roomKey: string, nextOpen: boolean) => {
    sendWs({ type: 'room:toggle-open', roomKey, isOpen: nextOpen });
  };

  const handleQuickCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChName.trim()) return;
    setCreatingCh(true);
    try {
      await apiFetch('/api/channels', {
        method: 'POST',
        body: JSON.stringify({
          name: newChName.trim(),
          type: newChType,
          description: newChDesc.trim(),
          modOnly: newChModOnly,
          ownerOnlyOpen: newChType === 'voice' ? newChStage : false,
        }),
      });
      notify(`Created ${newChType} channel "${newChName.trim()}"!`, 'success');
      setNewChName('');
      setNewChDesc('');
      setNewChModOnly(false);
      setNewChStage(false);
      setShowAddChannel(false);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not create channel.', 'error');
    } finally {
      setCreatingCh(false);
    }
  };

  const canPostInActiveChannel = view.kind !== 'channel' || view.channel !== 'announcement' || hasStaffAccess;

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canPostInActiveChannel) return;
    const content = draft.trim();
    if (!content) return;
    if (view.kind === 'channel') {
      sendWs({ type: 'chat:send', channel: view.channel, content });
    } else {
      sendWs({ type: 'dm:send', recipientId: view.userId, content });
    }
    setDraft('');
  };

  const sendFriendRequest = async (targetUserId: number) => {
    try {
      const res = await apiFetch<{ status: string }>('/api/friends/request', {
        method: 'POST',
        body: JSON.stringify({ targetUserId }),
      });
      notify(res.status === 'ACCEPTED' ? 'Friend request accepted!' : 'Friend request sent!', 'success');
      loadFriends();
      setSelectedMember(null);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not send friend request.', 'error');
    }
  };

  const respondFriend = async (id: number, action: 'accept' | 'decline') => {
    try {
      await apiFetch(`/api/friends/${id}/respond`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      notify(action === 'accept' ? 'Friend added! You can now chat & call privately.' : 'Request declined.', 'success');
      loadFriends();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not update request.', 'error');
    }
  };

  const startCall = async (targetId: number, peerName: string, mode: 'audio' | 'video') => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: mode === 'video' });
      callStreamRef.current = stream;
      setCallLocalStream(stream);
    } catch {
      notify('Could not access microphone/camera for call.', 'error');
      return;
    }
    setActiveCall({ peerId: targetId, peerName, mode, status: 'calling' });
    sendWs({ type: 'call:invite', targetUserId: targetId, mode });
  };

  const acceptIncomingCall = async () => {
    if (!incomingCall) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: incomingCall.mode === 'video',
      });
      callStreamRef.current = stream;
      setCallLocalStream(stream);
    } catch {
      notify('Could not access microphone/camera.', 'error');
      sendWs({ type: 'call:decline', targetUserId: incomingCall.fromUserId });
      setIncomingCall(null);
      return;
    }
    setActiveCall({
      peerId: incomingCall.fromUserId,
      peerName: incomingCall.fromDisplayName,
      mode: incomingCall.mode,
      status: 'connected',
    });
    sendWs({ type: 'call:accept', targetUserId: incomingCall.fromUserId, mode: incomingCall.mode });
    setIncomingCall(null);
  };

  const declineIncomingCall = () => {
    if (incomingCall) {
      sendWs({ type: 'call:decline', targetUserId: incomingCall.fromUserId });
      setIncomingCall(null);
    }
  };

  const hangupCall = () => {
    if (activeCall) {
      sendWs({ type: 'call:hangup', targetUserId: activeCall.peerId });
    }
    cleanupCall();
  };

  const getFriendStatus = (userId: number) => {
    if (friends.some((f) => f.user.id === userId)) return 'accepted';
    if (incomingReq.some((f) => f.user.id === userId)) return 'incoming';
    if (outgoingReq.some((f) => f.user.id === userId)) return 'outgoing';
    return 'none';
  };

  const openMemberCardById = (userId: number | null) => {
    if (!userId || userId === user?.id) return;
    const found = members.find((m) => m.id === userId);
    if (found) setSelectedMember(found);
  };

  const activeRoomObj = joinedRoom ? rooms.find((r) => r.roomKey === joinedRoom) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs text-[#847798]">Member Area / Live Hub</p>
          <h1 className="mt-1 font-display text-2xl font-bold text-[#F3EEF9]">
            Community Chat &amp; Voice
          </h1>
        </div>
        <span className="inline-flex items-center gap-2 text-xs text-[#b9adc9]">
          <span className={`w-2 h-2 rounded-full ${wsConnected ? 'bg-emerald-400' : 'bg-amber-400'}`} />
          <span>{onlineIds.length} online</span>
        </span>
      </div>

      {/* Active 1-on-1 Call Bar */}
      {activeCall && (
        <div className="p-4 rounded-xl bg-[#181222] border border-[#A855F7]/50 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm font-medium text-[#F3EEF9]">
              <Phone className="w-4 h-4 text-[#F472B6]" />
              <span>
                {activeCall.status === 'calling' ? 'Calling' : 'Connected with'} {activeCall.peerName} (
                {activeCall.mode})
              </span>
            </div>
            <button
              type="button"
              onClick={hangupCall}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer"
            >
              <PhoneOff className="w-3.5 h-3.5" />
              <span>Hang Up</span>
            </button>
          </div>
          {activeCall.mode === 'video' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <VideoTile stream={callLocalStream} label="You" muted />
              <VideoTile stream={callRemoteStream} label={activeCall.peerName} />
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[580px]">
        {/* Channels, Voice Rooms & Friends Sidebar */}
        <aside className="lg:col-span-3 rounded-xl bg-[#110d18] border border-[#261e34] p-4 space-y-6 flex flex-col">
          {/* Text Channels */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between px-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#847798]">
                Text Channels
              </p>
              {user?.isOwner && (
                <button
                  type="button"
                  onClick={() => {
                    setNewChType('text');
                    setShowAddChannel(true);
                  }}
                  title="Add text channel"
                  className="inline-flex items-center gap-0.5 text-[11px] text-[#F472B6] hover:underline cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              )}
            </div>
            {textChannels.map((ch) => {
              const active = view.kind === 'channel' && view.channel === ch.slug;
              return (
                <button
                  key={ch.slug}
                  type="button"
                  onClick={() => setView({ kind: 'channel', channel: ch.slug })}
                  className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-sm font-medium cursor-pointer transition-colors ${
                    active
                      ? ch.modOnly
                        ? 'bg-[#181222] text-[#F472B6] border border-[#F472B6]/40'
                        : 'bg-[#181222] text-[#F3EEF9] border border-[#392c4e]'
                      : 'text-[#b9adc9] hover:bg-[#181222]/60'
                  }`}
                >
                  {ch.modOnly ? (
                    <Shield className="w-4 h-4 text-[#F472B6] shrink-0" />
                  ) : ch.slug === 'fan-art' ? (
                    <Palette className="w-4 h-4 text-[#F472B6] shrink-0" />
                  ) : (
                    <Hash className="w-4 h-4 text-[#C084FC] shrink-0" />
                  )}
                  <span className="truncate">{ch.name}</span>
                </button>
              );
            })}
          </div>

          {/* Voice / Video Rooms */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#847798]">
                Voice &amp; Stage
              </p>
              {user?.isOwner && (
                <button
                  type="button"
                  onClick={() => {
                    setNewChType('voice');
                    setShowAddChannel(true);
                  }}
                  title="Add voice channel"
                  className="inline-flex items-center gap-0.5 text-[11px] text-[#F472B6] hover:underline cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              )}
            </div>
            {rooms.map((room) => {
              const isJoined = joinedRoom === room.roomKey;
              const isStage = Boolean(room.ownerOnlyOpen || room.roomKey === 'event_stage');
              return (
                <div key={room.roomKey} className="space-y-1">
                  <button
                    type="button"
                    onClick={() => (isJoined ? leaveRoom() : joinRoom(room.roomKey))}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-sm font-medium cursor-pointer transition-colors ${
                      isJoined
                        ? 'bg-[#A855F7]/20 text-[#F3EEF9] border border-[#A855F7]/50'
                        : 'text-[#b9adc9] hover:bg-[#181222]/60'
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      {isStage ? (
                        <Radio className={`w-4 h-4 shrink-0 ${room.isOpen ? 'text-emerald-400' : 'text-[#847798]'}`} />
                      ) : room.modOnly ? (
                        <Lock className="w-4 h-4 shrink-0 text-[#F472B6]" />
                      ) : (
                        <Volume2 className="w-4 h-4 shrink-0 text-[#C084FC]" />
                      )}
                      <span className="truncate">{room.name}</span>
                    </span>
                    <span className="text-[11px] text-[#847798] shrink-0">
                      {isStage && !room.isOpen ? 'Closed' : room.participants.length}
                    </span>
                  </button>

                  {isStage && user?.isOwner && (
                    <button
                      type="button"
                      onClick={() => toggleRoomOpen(room.roomKey, !room.isOpen)}
                      className="ml-2 text-[11px] font-medium text-[#F472B6] hover:underline cursor-pointer"
                    >
                      {room.isOpen ? `Close ${room.name}` : `Open ${room.name}`}
                    </button>
                  )}

                  {room.participants.length > 0 && (
                    <div className="pl-6 space-y-1">
                      {room.participants.map((p) => (
                        <div key={p.userId} className="flex items-center gap-2 text-xs text-[#b9adc9]">
                          <Avatar src={p.avatarUrl} name={p.displayName} size="xs" />
                          <span className="truncate">{p.displayName}</span>
                          {p.muted && <MicOff className="w-3 h-3 text-rose-400 shrink-0" />}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Friends & Requests */}
          <div className="space-y-2 pt-3 border-t border-[#261e34]">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#847798] px-2">
              Friends ({friends.length})
            </p>

            {incomingReq.length > 0 && (
              <div className="space-y-1.5 mb-2">
                {incomingReq.map((req) => (
                  <div
                    key={req.id}
                    className="p-2 rounded-lg bg-[#181222] border border-[#F472B6]/30 space-y-1.5"
                  >
                    <p className="text-xs text-[#F3EEF9] truncate">{req.user.displayName}</p>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => respondFriend(req.id, 'accept')}
                        className="flex-1 py-1 rounded bg-[#A855F7] text-white text-[11px] font-semibold cursor-pointer"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => respondFriend(req.id, 'decline')}
                        className="flex-1 py-1 rounded bg-[#09070D] border border-[#392c4e] text-[#847798] text-[11px] cursor-pointer"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {friends.length === 0 ? (
              <p className="px-2 text-xs text-[#847798]">
                Click any member in chat to send a friend request for private chat &amp; video calls.
              </p>
            ) : (
              <div className="space-y-1">
                {friends.map((f) => {
                  const isOnline = onlineIds.includes(f.user.id);
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() =>
                        setView({
                          kind: 'dm',
                          userId: f.user.id,
                          displayName: f.user.displayName,
                          username: f.user.username,
                          avatarUrl: f.user.avatarUrl,
                        })
                      }
                      className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left text-xs transition-colors cursor-pointer ${
                        view.kind === 'dm' && view.userId === f.user.id
                          ? 'bg-[#181222] text-[#F3EEF9]'
                          : 'text-[#b9adc9] hover:bg-[#181222]/60'
                      }`}
                    >
                      <div className="relative shrink-0">
                        <Avatar src={f.user.avatarUrl} name={f.user.displayName} size="xs" />
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border border-[#110d18] ${
                            isOnline ? 'bg-emerald-400' : 'bg-[#4b415a]'
                          }`}
                        />
                      </div>
                      <span className="truncate font-medium">{f.user.displayName}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </aside>

        {/* Main Chat + Voice Stage Panel */}
        <section className="lg:col-span-9 flex flex-col gap-4 min-w-0">
          {/* Active Voice Room Panel */}
          {activeRoomObj && (
            <div className="rounded-xl bg-[#110d18] border border-[#A855F7]/40 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#F3EEF9]">
                  <Volume2 className="w-4 h-4 text-[#F472B6]" />
                  <span>Connected: {activeRoomObj.name}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleMute}
                    className={`p-2 rounded-lg border text-xs cursor-pointer ${
                      muted
                        ? 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                        : 'bg-[#181222] border-[#392c4e] text-[#F3EEF9]'
                    }`}
                    title={muted ? 'Unmute' : 'Mute'}
                  >
                    {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>
                  {activeRoomObj.roomKey !== 'important-meetings' && (
                    <button
                    type="button"
                    onClick={toggleCamera}
                    className={`p-2 rounded-lg border text-xs cursor-pointer ${
                      cameraOn
                        ? 'bg-[#A855F7]/20 border-[#A855F7] text-[#F3EEF9]'
                        : 'bg-[#181222] border-[#392c4e] text-[#b9adc9]'
                    }`}
                    title={cameraOn ? 'Turn camera off' : 'Turn camera on'}
                  >
                    {cameraOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
                  </button>
                  )}
                  <button
                    type="button"
                    onClick={leaveRoom}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    <PhoneOff className="w-3.5 h-3.5" />
                    <span>Leave</span>
                  </button>
                </div>
              </div>

              {activeRoomObj.roomKey === 'important-meetings' ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  <div className="rounded-xl bg-[#09070D] border border-[#2f2441] p-4 flex flex-col items-center gap-2 text-center">
                    <div className="w-12 h-12 rounded-full bg-[#A855F7]/20 flex items-center justify-center">
                      <Mic className="w-5 h-5 text-[#C084FC]" />
                    </div>
                    <span className="text-xs font-medium text-[#F3EEF9]">{user?.displayName || 'You'} (You)</span>
                    <span className="text-[10px] text-[#847798]">Microphone connected</span>
                  </div>
                  {Object.entries(peerStreams).map(([peerId, stream]) => {
                    const p = activeRoomObj.participants.find((x) => x.userId === Number(peerId));
                    return (
                      <div key={peerId} className="rounded-xl bg-[#09070D] border border-[#2f2441] p-4 flex flex-col items-center gap-2 text-center">
                        <audio autoPlay ref={(element) => { if (element) element.srcObject = stream; }} />
                        <div className="w-12 h-12 rounded-full bg-[#F472B6]/15 flex items-center justify-center">
                          <Volume2 className="w-5 h-5 text-[#F472B6]" />
                        </div>
                        <span className="text-xs font-medium text-[#F3EEF9]">{p?.displayName || `Member #${peerId}`}</span>
                        <span className="text-[10px] text-[#847798]">Voice connected</span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  <VideoTile stream={localStream} label={`${user?.displayName || 'You'} (You)`} muted />
                  {Object.entries(peerStreams).map(([peerId, stream]) => {
                    const p = activeRoomObj.participants.find((x) => x.userId === Number(peerId));
                    return <VideoTile key={peerId} stream={stream} label={p?.displayName || `Member #${peerId}`} />;
                  })}
                </div>
              )}
            </div>
          )}

          {/* Chat Container */}
          <div className="flex-1 rounded-xl bg-[#110d18] border border-[#261e34] flex flex-col min-h-[440px]">
            {/* Chat Header */}
            <div className="px-5 py-3.5 border-b border-[#261e34] flex items-center justify-between gap-3">
              {view.kind === 'channel' ? (
                <div className="flex items-center justify-between w-full gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    {textChannels.find((c) => c.slug === view.channel)?.modOnly ? (
                      <Shield className="w-4 h-4 text-[#F472B6] shrink-0" />
                    ) : view.channel === 'fan-art' ? (
                      <Palette className="w-4 h-4 text-[#F472B6] shrink-0" />
                    ) : (
                      <Hash className="w-4 h-4 text-[#C084FC] shrink-0" />
                    )}
                    <span className="font-display font-semibold text-[#F3EEF9] truncate">
                      {textChannels.find((c) => c.slug === view.channel)?.name || view.channel}
                      {textChannels.find((c) => c.slug === view.channel)?.modOnly ? ' (Staff Only)' : ''}
                    </span>
                  </div>
                  {view.channel === 'fan-art' && onOpenFanArt && (
                    <button
                      type="button"
                      onClick={onOpenFanArt}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F472B6] hover:bg-[#EC4899] text-[#09070D] text-xs font-semibold cursor-pointer shrink-0"
                    >
                      <Palette className="w-3.5 h-3.5" />
                      <span>Open Fan Art Gallery</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex items-center justify-between w-full gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar src={view.avatarUrl} name={view.displayName} size="xs" />
                    <span className="font-display font-semibold text-[#F3EEF9] truncate">
                      {view.displayName}
                    </span>
                    <span className="text-xs text-[#847798]">@{view.username}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => startCall(view.userId, view.displayName, 'audio')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#181222] hover:bg-[#261e34] border border-[#392c4e] text-xs font-medium text-[#F3EEF9] cursor-pointer"
                    >
                      <Phone className="w-3.5 h-3.5 text-[#C084FC]" />
                      <span>Call</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => startCall(view.userId, view.displayName, 'video')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] text-xs font-semibold text-white cursor-pointer"
                    >
                      <Video className="w-3.5 h-3.5" />
                      <span>Video</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {view.kind === 'channel' && textChannels.find((c) => c.slug === view.channel)?.modOnly && (
              <div className="px-5 py-2 bg-[#181222] border-b border-[#261e34] text-[11px] font-mono-tabular text-[#C084FC]">
                Commands: /warn @user reason · /timeout @user minutes reason · /kick @user reason · /spark @user reason · /ban @user reason · /unban @user · /help
              </div>
            )}

            {/* Message Feed */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 max-h-[420px]">
              {view.kind === 'channel' ? (
                messages.length === 0 ? (
                  <p className="text-sm text-[#847798] py-8 text-center">
                    No messages here yet. Say hello to Malt&apos;s Army!
                  </p>
                ) : (
                  messages.map((m) => (
                    <div
                      key={m.id}
                      className={`flex items-start gap-3 ${
                        m.messageType === 'command'
                          ? 'p-3 rounded-lg bg-[#181222] border border-[#F472B6]/30'
                          : m.messageType === 'system'
                            ? 'p-2.5 rounded-lg bg-[#A855F7]/10 border border-[#A855F7]/25'
                            : ''
                      }`}
                    >
                      {m.userId ? (
                        <button
                          type="button"
                          onClick={() => openMemberCardById(m.userId)}
                          className="shrink-0 cursor-pointer"
                        >
                          <Avatar src={m.avatarUrl} name={m.displayName} size="sm" />
                        </button>
                      ) : (
                        <div className="w-9 h-9 rounded-md bg-[#261e34] flex items-center justify-center shrink-0">
                          <Shield className="w-4 h-4 text-[#F472B6]" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-2">
                          {m.userId ? (
                            <button
                              type="button"
                              onClick={() => openMemberCardById(m.userId)}
                              className="text-sm font-semibold hover:underline cursor-pointer"
                              style={{ color: m.roleColor || '#F3EEF9' }}
                            >
                              {m.displayName}
                            </button>
                          ) : (
                            <span className="text-sm font-semibold text-[#F472B6]">{m.displayName}</span>
                          )}
                          <span className="text-[11px] font-mono-tabular text-[#847798]">
                            {formatDateTime(m.createdAt)}
                          </span>
                        </div>
                        <p className="mt-0.5 text-sm text-[#e7dff2] whitespace-pre-wrap break-words">
                          {m.content}
                        </p>
                      </div>
                    </div>
                  ))
                )
              ) : dmMessages.length === 0 ? (
                <p className="text-sm text-[#847798] py-8 text-center">
                  Start your private conversation with {view.displayName}.
                </p>
              ) : (
                dmMessages.map((m) => (
                  <div key={m.id} className="flex items-start gap-3">
                    <Avatar src={m.senderAvatarUrl} name={m.senderDisplayName} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2">
                        <span className="text-sm font-semibold text-[#F3EEF9]">{m.senderDisplayName}</span>
                        <span className="text-[11px] font-mono-tabular text-[#847798]">
                          {formatDateTime(m.createdAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-sm text-[#e7dff2] whitespace-pre-wrap break-words">
                        {m.content}
                      </p>
                    </div>
                  </div>
                ))
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Composer */}
            {canPostInActiveChannel ? (
            <form onSubmit={handleSendMessage} className="p-4 border-t border-[#261e34] flex gap-2.5">
              <input
                type="text"
                maxLength={1500}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={
                  view.kind === 'channel'
                    ? textChannels.find((c) => c.slug === view.channel)?.modOnly
                      ? `Message #${view.channel} or type /warn /timeout /kick /ban /help…`
                      : `Message #${textChannels.find((c) => c.slug === view.channel)?.name || view.channel}…`
                    : `Message @${view.username}…`
                }
                className="flex-1 min-w-0 px-4 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9] placeholder:text-[#847798]"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] text-white text-sm font-semibold cursor-pointer shrink-0"
              >
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">Send</span>
              </button>
            </form>
            ) : (
              <div className="p-4 border-t border-[#261e34] text-center text-xs text-[#847798]">Only Malt, Owners, Admins, and Moderators can post announcements.</div>
            )}
          </div>
        </section>
      </div>

      {/* Quick Online Members Strip to Select & Add Friends */}
      <div className="rounded-xl bg-[#110d18] border border-[#261e34] p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#847798]">
          <Users className="w-3.5 h-3.5 text-[#C084FC]" />
          <span>Community Members — Select to Add Friend, Chat or Call</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {members
            .filter((m) => m.id !== user?.id)
            .slice(0, 24)
            .map((m) => {
              const online = onlineIds.includes(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedMember(m)}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#09070D] hover:bg-[#181222] border border-[#261e34] hover:border-[#392c4e] text-xs text-[#F3EEF9] cursor-pointer transition-colors"
                >
                  <span className={`w-2 h-2 rounded-full ${online ? 'bg-emerald-400' : 'bg-[#4b415a]'}`} />
                  <span>{m.displayName}</span>
                </button>
              );
            })}
        </div>
      </div>

      {/* Member Quick Action Modal */}
      {selectedMember && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[85] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-xl bg-[#110d18] border border-[#2f2441] p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <Avatar src={selectedMember.avatarUrl} name={selectedMember.displayName} size="md" />
                <div>
                  <h3 className="font-display font-bold text-[#F3EEF9]">{selectedMember.displayName}</h3>
                  <p className="text-xs text-[#847798]">@{selectedMember.username}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMember(null)}
                className="text-[#847798] hover:text-[#F3EEF9] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {selectedMember.roles.map((r) => (
                <RoleTag key={r.id} name={r.name} color={r.color} />
              ))}
            </div>
            {selectedMember.discordUsername && (
              <p className="text-xs text-[#b9adc9] font-mono-tabular">
                Discord: {selectedMember.discordUsername}
              </p>
            )}
            <div className="pt-2 space-y-2">
              {getFriendStatus(selectedMember.id) === 'accepted' ? (
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setView({
                        kind: 'dm',
                        userId: selectedMember.id,
                        displayName: selectedMember.displayName,
                        username: selectedMember.username,
                        avatarUrl: selectedMember.avatarUrl,
                      });
                      setSelectedMember(null);
                    }}
                    className="flex flex-col items-center gap-1 py-2.5 rounded-lg bg-[#181222] hover:bg-[#261e34] border border-[#392c4e] text-xs text-[#F3EEF9] cursor-pointer"
                  >
                    <MessageSquare className="w-4 h-4 text-[#C084FC]" />
                    <span>Chat</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      startCall(selectedMember.id, selectedMember.displayName, 'audio');
                      setSelectedMember(null);
                    }}
                    className="flex flex-col items-center gap-1 py-2.5 rounded-lg bg-[#181222] hover:bg-[#261e34] border border-[#392c4e] text-xs text-[#F3EEF9] cursor-pointer"
                  >
                    <Phone className="w-4 h-4 text-[#C084FC]" />
                    <span>Call</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      startCall(selectedMember.id, selectedMember.displayName, 'video');
                      setSelectedMember(null);
                    }}
                    className="flex flex-col items-center gap-1 py-2.5 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] text-xs text-white font-semibold cursor-pointer"
                  >
                    <Video className="w-4 h-4" />
                    <span>Video</span>
                  </button>
                </div>
              ) : getFriendStatus(selectedMember.id) === 'outgoing' ? (
                <div className="w-full py-2.5 rounded-lg bg-[#181222] border border-[#392c4e] text-center text-xs text-[#b9adc9] flex items-center justify-center gap-1.5">
                  <UserCheck className="w-4 h-4 text-[#C084FC]" />
                  <span>Friend request pending</span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => sendFriendRequest(selectedMember.id)}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] text-white text-sm font-semibold cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Send Friend Request</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Incoming Call Modal */}
      {incomingCall && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[95] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-xs rounded-xl bg-[#110d18] border border-[#F472B6]/50 p-6 text-center space-y-4">
            <Avatar src={incomingCall.fromAvatarUrl} name={incomingCall.fromDisplayName} size="lg" className="mx-auto" />
            <div>
              <p className="text-xs text-[#F472B6]">
                Incoming {incomingCall.mode === 'video' ? 'Video' : 'Voice'} Call
              </p>
              <h3 className="mt-1 font-display text-xl font-bold text-[#F3EEF9]">
                {incomingCall.fromDisplayName}
              </h3>
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={declineIncomingCall}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold cursor-pointer"
              >
                <PhoneOff className="w-4 h-4" />
                <span>Decline</span>
              </button>
              <button
                type="button"
                onClick={acceptIncomingCall}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Accept</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Create Channel Modal (Owners) */}
      {showAddChannel && user?.isOwner && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Create Channel"
          className="fixed inset-0 z-[95] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowAddChannel(false)}
        >
          <div
            className="w-full max-w-md rounded-xl bg-[#110d18] border border-[#392c4e] p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-[#F3EEF9]">Create Channel</h3>
                <p className="text-xs text-[#b9adc9]">
                  Add a new text or voice channel for Malt&apos;s Army.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setShowAddChannel(false)}
                className="p-1.5 rounded-lg text-[#b9adc9] hover:text-[#F3EEF9] hover:bg-[#181222] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleQuickCreateChannel} className="space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setNewChType('text')}
                  className={`flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-semibold border cursor-pointer transition-colors ${
                    newChType === 'text'
                      ? 'bg-[#A855F7]/20 border-[#A855F7] text-[#F3EEF9]'
                      : 'bg-[#181222] border-[#261e35] text-[#b9adc9] hover:border-[#392c4e]'
                  }`}
                >
                  <Hash className="w-4 h-4" />
                  <span>Text Channel</span>
                </button>
                <button
                  type="button"
                  onClick={() => setNewChType('voice')}
                  className={`flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-semibold border cursor-pointer transition-colors ${
                    newChType === 'voice'
                      ? 'bg-[#F472B6]/20 border-[#F472B6] text-[#F3EEF9]'
                      : 'bg-[#181222] border-[#261e35] text-[#b9adc9] hover:border-[#392c4e]'
                  }`}
                >
                  <Volume2 className="w-4 h-4" />
                  <span>Voice / Stage</span>
                </button>
              </div>

              <div>
                <label
                  htmlFor="quick-ch-name"
                  className="block text-xs font-semibold text-[#b9adc9] mb-1.5"
                >
                  Channel Name
                </label>
                <input
                  id="quick-ch-name"
                  type="text"
                  required
                  maxLength={32}
                  value={newChName}
                  onChange={(e) => setNewChName(e.target.value)}
                  placeholder={newChType === 'text' ? 'e.g. screenshots' : 'e.g. Hangout Room'}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0d0a12] border border-[#261e35] focus:border-[#A855F7] outline-none text-sm text-[#F3EEF9]"
                />
              </div>

              <div>
                <label
                  htmlFor="quick-ch-desc"
                  className="block text-xs font-semibold text-[#b9adc9] mb-1.5"
                >
                  Description (optional)
                </label>
                <input
                  id="quick-ch-desc"
                  type="text"
                  maxLength={140}
                  value={newChDesc}
                  onChange={(e) => setNewChDesc(e.target.value)}
                  placeholder="What is this channel for?"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0d0a12] border border-[#261e35] focus:border-[#A855F7] outline-none text-sm text-[#F3EEF9]"
                />
              </div>

              <div className="space-y-2.5 pt-1">
                <label className="flex items-center gap-2.5 text-sm text-[#b9adc9] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newChModOnly}
                    onChange={(e) => setNewChModOnly(e.target.checked)}
                    className="accent-[#F472B6] w-4 h-4 rounded"
                  />
                  <Shield className="w-4 h-4 text-[#F472B6]" />
                  <span>Staff only (Mods &amp; Owners)</span>
                </label>

                {newChType === 'voice' && (
                  <label className="flex items-center gap-2.5 text-sm text-[#b9adc9] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newChStage}
                      onChange={(e) => setNewChStage(e.target.checked)}
                      className="accent-[#A855F7] w-4 h-4 rounded"
                    />
                    <Radio className="w-4 h-4 text-[#C084FC]" />
                    <span>Stage mode (only Owners can open/close)</span>
                  </label>
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddChannel(false)}
                  className="px-4 py-2 rounded-lg bg-[#181222] hover:bg-[#221a30] text-sm font-medium text-[#b9adc9] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingCh || !newChName.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{creatingCh ? 'Creating...' : 'Create Channel'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
