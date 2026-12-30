import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Flag, Mic, Plus, Send, Square, Users } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { BACKEND_ORIGIN, extractErrorMessage, speakflowApi } from '../../services/api';
import type { RoomMessage, VoiceMessage } from '../../types/api';
import { Badge, Button, Card, LoadingState, PageHeader } from '../../components/ui';

export const ConversationRoomPage: React.FC = () => {
  const { auth } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState('');
  const [roomType, setRoomType] = useState<'one_to_one' | 'group'>('group');
  const [level, setLevel] = useState<'beginner' | 'intermediate' | 'advanced'>('beginner');
  const [messageInput, setMessageInput] = useState('');
  const [liveMessages, setLiveMessages] = useState<RoomMessage[]>([]);
  const [liveVoices, setLiveVoices] = useState<VoiceMessage[]>([]);
  const [recordingVoice, setRecordingVoice] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startTimeRef = useRef<number>(0);

  const roomsQuery = useQuery({
    queryKey: ['conversation-rooms'],
    queryFn: speakflowApi.listRooms,
  });

  const rooms = roomsQuery.data || [];
  const activeRoom = rooms.find((r) => r.id === selectedRoomId) || rooms[0] || null;

  const messagesQuery = useQuery({
    queryKey: ['room-messages', activeRoom?.id],
    queryFn: () => speakflowApi.listRoomMessages(activeRoom!.id),
    enabled: Boolean(activeRoom?.id && activeRoom.joined),
    refetchInterval: 4000,
  });

  const voicesQuery = useQuery({
    queryKey: ['room-voices', activeRoom?.id],
    queryFn: () => speakflowApi.listVoiceMessages(activeRoom!.id),
    enabled: Boolean(activeRoom?.id && activeRoom.joined),
    refetchInterval: 4000,
  });

  useEffect(() => {
    setLiveMessages(messagesQuery.data || []);
  }, [messagesQuery.data]);

  useEffect(() => {
    setLiveVoices(voicesQuery.data || []);
  }, [voicesQuery.data]);

  useEffect(() => {
    if (!activeRoom?.id || !activeRoom.joined) return;
    const wsOrigin = BACKEND_ORIGIN.replace(/^http/, 'ws');
    const ws = new WebSocket(`${wsOrigin}/api/v1/rooms/${activeRoom.id}/ws`);
    ws.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(ev.data) as { type: string; data: unknown };
        if (parsed.type === 'text_message') {
          const msg = parsed.data as RoomMessage;
          setLiveMessages((prev) =>
            prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
          );
        } else if (parsed.type === 'voice_message') {
          const vm = parsed.data as VoiceMessage;
          setLiveVoices((prev) =>
            prev.some((v) => v.id === vm.id) ? prev : [...prev, vm]
          );
        }
      } catch {
        // ignore malformed frames
      }
    };
    wsRef.current = ws;
    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [activeRoom?.id, activeRoom?.joined]);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !topic.trim()) return;
    try {
      const created = await speakflowApi.createRoom({
        title: title.trim(),
        topic: topic.trim(),
        room_type: roomType,
        difficulty_level: level,
        max_participants: roomType === 'one_to_one' ? 2 : 8,
      });
      setTitle('');
      setTopic('');
      setSelectedRoomId(created.id);
      pushToast('Conversation room created!', 'success');
      await queryClient.invalidateQueries({ queryKey: ['conversation-rooms'] });
    } catch (err) {
      pushToast(extractErrorMessage(err));
    }
  };

  const handleJoin = async (roomId: string) => {
    try {
      await speakflowApi.joinRoom(roomId);
      setSelectedRoomId(roomId);
      await queryClient.invalidateQueries({ queryKey: ['conversation-rooms'] });
    } catch (err) {
      pushToast(extractErrorMessage(err));
    }
  };

  const handleLeave = async (roomId: string) => {
    try {
      await speakflowApi.leaveRoom(roomId);
      await queryClient.invalidateQueries({ queryKey: ['conversation-rooms'] });
    } catch (err) {
      pushToast(extractErrorMessage(err));
    }
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoom || !messageInput.trim()) return;
    try {
      const saved = await speakflowApi.postRoomMessage(activeRoom.id, messageInput.trim());
      setMessageInput('');
      setLiveMessages((prev) =>
        prev.some((m) => m.id === saved.id) ? prev : [...prev, saved]
      );
    } catch (err) {
      pushToast(extractErrorMessage(err));
    }
  };

  const toggleVoiceNote = async () => {
    if (!activeRoom) return;
    if (!recordingVoice) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const rec = new MediaRecorder(stream);
        chunksRef.current = [];
        startTimeRef.current = Date.now();
        rec.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunksRef.current.push(ev.data);
        };
        rec.onstop = async () => {
          const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
          stream.getTracks().forEach((t) => t.stop());
          const duration = Math.max(1, (Date.now() - startTimeRef.current) / 1000);
          const fd = new FormData();
          fd.append('audio', blob, 'room-voice.webm');
          fd.append('duration_seconds', duration.toFixed(1));
          fd.append('consent_confirmed', 'true');
          try {
            const vm = await speakflowApi.uploadVoiceMessage(activeRoom.id, fd);
            setLiveVoices((prev) => (prev.some((v) => v.id === vm.id) ? prev : [...prev, vm]));
          } catch (err) {
            pushToast(extractErrorMessage(err));
          }
        };
        rec.start();
        recorderRef.current = rec;
        setRecordingVoice(true);
      } catch {
        pushToast('Microphone permission is needed to send a voice note.');
      }
    } else {
      recorderRef.current?.stop();
      setRecordingVoice(false);
    }
  };

  const handleReport = async (reportedUserId: string, messageId?: string) => {
    const reason = window.prompt('Reason for reporting this message or user:');
    if (!reason) return;
    try {
      await speakflowApi.reportUser({
        reported_user_id: reportedUserId,
        room_id: activeRoom?.id,
        message_id: messageId,
        reason,
      });
      pushToast('Report submitted to moderators.', 'success');
    } catch (err) {
      pushToast(extractErrorMessage(err));
    }
  };

  const handleBlock = async (blockedUserId: string) => {
    try {
      await speakflowApi.blockUser(blockedUserId);
      pushToast('User blocked. Their messages are now hidden.', 'success');
      await queryClient.invalidateQueries({ queryKey: ['room-messages', activeRoom?.id] });
      await queryClient.invalidateQueries({ queryKey: ['room-voices', activeRoom?.id] });
    } catch (err) {
      pushToast(extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader
        title="Human Conversation Room"
        subtitle="Practice real conversations 1-on-1 or in small moderated groups using text and voice messages."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Room Sidebar & Creator */}
        <div className="lg:col-span-4 space-y-4">
          <Card tone="midnight" className="space-y-3 border-soft-mauve">
            <h2 className="text-base font-bold text-ivory">Create Topic Room</h2>
            <form onSubmit={handleCreateRoom} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Room title (e.g., Morning Coffee Chat)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-xl border border-soft-mauve bg-ivory px-3 py-2 text-sm font-medium text-deep-night focus:border-blush-pink focus:outline-none"
              />
              <input
                type="text"
                required
                placeholder="Topic (e.g., Daily routines & hobbies)"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                className="w-full rounded-xl border border-soft-mauve bg-ivory px-3 py-2 text-sm font-medium text-deep-night focus:border-blush-pink focus:outline-none"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={roomType}
                  onChange={(e) => setRoomType(e.target.value as typeof roomType)}
                  className="rounded-xl border border-soft-mauve bg-ivory px-3 py-2 text-xs font-bold text-deep-night"
                >
                  <option value="group">Group Room</option>
                  <option value="one_to_one">1-to-1 Room</option>
                </select>
                <select
                  value={level}
                  onChange={(e) => setLevel(e.target.value as typeof level)}
                  className="rounded-xl border border-soft-mauve bg-ivory px-3 py-2 text-xs font-bold text-deep-night"
                >
                  <option value="beginner">Beginner</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced</option>
                </select>
              </div>
              <Button type="submit" variant="primary" className="w-full" size="sm">
                <Plus className="h-4 w-4" />
                Open Room
              </Button>
            </form>
          </Card>

          <Card tone="ivory" className="space-y-3 border-soft-mauve">
            <h2 className="text-sm font-bold text-royal-plum">Active Rooms</h2>
            {roomsQuery.isLoading ? (
              <LoadingState compact label="Loading rooms..." />
            ) : rooms.length === 0 ? (
              <p className="text-xs font-medium text-deep-night/75">
                No active rooms yet—create the first conversation room above!
              </p>
            ) : (
              <div className="space-y-2">
                {rooms.map((room) => (
                  <div
                    key={room.id}
                    className={`rounded-xl border p-3 space-y-2 ${
                      activeRoom?.id === room.id
                        ? 'border-blush-pink bg-midnight text-ivory'
                        : 'border-soft-mauve bg-ivory text-deep-night'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedRoomId(room.id)}
                        className="text-left cursor-pointer"
                      >
                        <p className="text-sm font-bold">{room.title}</p>
                        <p
                          className={`text-xs font-medium ${
                            activeRoom?.id === room.id ? 'text-ivory/80' : 'text-soft-mauve'
                          }`}
                        >
                          {room.topic}
                        </p>
                      </button>
                      <Badge tone={activeRoom?.id === room.id ? 'blush' : 'plum'}>
                        {room.member_count}/{room.max_participants}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span
                        className={`font-semibold capitalize ${
                          activeRoom?.id === room.id ? 'text-blush-pink' : 'text-soft-mauve'
                        }`}
                      >
                        {room.room_type.replace('_', '-')} • {room.difficulty_level}
                      </span>
                      {room.joined ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => void handleLeave(room.id)}
                        >
                          Leave
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="primary"
                          onClick={() => void handleJoin(room.id)}
                        >
                          Join
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* Active Room Feed */}
        <Card
          tone="ivory"
          className="lg:col-span-8 flex flex-col min-h-[520px] justify-between space-y-4 border-soft-mauve"
        >
          {!activeRoom ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center space-y-2">
              <Users className="h-8 w-8 text-royal-plum" />
              <h2 className="text-lg font-bold text-royal-plum">Join or Create a Room</h2>
              <p className="text-sm font-medium text-deep-night/80 max-w-md">
                SpeakFlow Conversation Rooms include report & block controls so every learner feels
                safe practicing English.
              </p>
            </div>
          ) : !activeRoom.joined ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center space-y-4">
              <h2 className="text-xl font-bold text-royal-plum">{activeRoom.title}</h2>
              <p className="text-sm font-medium text-deep-night/80">{activeRoom.topic}</p>
              <Button variant="primary" onClick={() => void handleJoin(activeRoom.id)}>
                Join Conversation Room
              </Button>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-soft-mauve pb-3">
                <div>
                  <h2 className="text-lg font-bold text-royal-plum">{activeRoom.title}</h2>
                  <p className="text-xs font-medium text-soft-mauve">Topic: {activeRoom.topic}</p>
                </div>
                <Badge tone="midnight">{activeRoom.difficulty_level}</Badge>
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto max-h-[380px] pr-1">
                {liveMessages.map((m) => {
                  const isSelf = m.user_id === auth?.user.id;
                  return (
                    <div
                      key={m.id}
                      className={`rounded-xl border border-soft-mauve p-3 text-sm ${
                        isSelf
                          ? 'bg-royal-plum text-ivory ml-8'
                          : 'bg-midnight text-ivory mr-8'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-bold mb-1">
                        <span className="text-blush-pink">{m.sender_name}</span>
                        {!isSelf && (
                          <div className="flex items-center gap-2 text-ivory/75">
                            <button
                              type="button"
                              onClick={() => void handleReport(m.user_id, m.id)}
                              title="Report message"
                              className="hover:text-blush-pink cursor-pointer"
                            >
                              <Flag className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleBlock(m.user_id)}
                              title="Block user"
                              className="hover:text-blush-pink cursor-pointer"
                            >
                              <Ban className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                      <p className="font-medium">{m.content}</p>
                    </div>
                  );
                })}

                {liveVoices.map((vm) => (
                  <div
                    key={vm.id}
                    className="rounded-xl border border-soft-mauve bg-midnight p-3 space-y-2 text-ivory"
                  >
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-blush-pink">Voice message from {vm.sender_name}</span>
                      <span className="text-ivory/80">{Math.round(vm.duration_seconds)}s</span>
                    </div>
                    <audio
                      controls
                      crossOrigin="use-credentials"
                      src={`${BACKEND_ORIGIN}${vm.audio_url}`}
                      className="w-full"
                    />
                  </div>
                ))}
              </div>

              <form
                onSubmit={handleSendText}
                className="flex flex-wrap gap-2 border-t border-soft-mauve pt-3"
              >
                <input
                  type="text"
                  value={messageInput}
                  onChange={(e) => setMessageInput(e.target.value)}
                  placeholder="Share an English message..."
                  className="flex-1 min-w-[180px] rounded-xl border border-soft-mauve bg-ivory px-4 py-2.5 text-sm font-medium text-deep-night focus:border-blush-pink focus:outline-none"
                />
                <Button
                  type="button"
                  variant={recordingVoice ? 'primary' : 'secondary'}
                  onClick={() => void toggleVoiceNote()}
                >
                  {recordingVoice ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  {recordingVoice ? 'Stop Voice' : 'Voice Note'}
                </Button>
                <Button type="submit" variant="primary">
                  <Send className="h-4 w-4" />
                  Send
                </Button>
              </form>
            </>
          )}
        </Card>
      </div>
    </div>
  );
};
