import { router } from 'expo-router';
import { Pressable, TextInput, View, useWindowDimensions } from 'react-native';
import { useState } from 'react';
import { Bookmark, Heart, MessageCircle, Pencil, Trash2 } from 'lucide-react-native';
import { AppDialog, Avatar, Button, ConfirmDialog, Copy } from '@/components/ui';
import { CategoryBadge } from '@/components/Category';
import { ActivityPhoto } from '@/components/ActivityPhoto';
import { colors, fonts } from '@/theme/tokens.json';
import { socialAuthor } from '@/utils/socialAuthor';
import {
  deleteSocialPost,
  reportSocialPost,
  updateSocialPost,
  type SocialPost,
} from '@/services/supabase/social';

export function SocialPostCard({
  post,
  userId,
  liked,
  saved = false,
  onToggleLike,
  onToggleSaved,
  onRemoved,
  detail = false,
}: {
  post: SocialPost;
  userId: string;
  liked: boolean;
  saved?: boolean;
  onToggleLike: (postId: string) => void;
  onToggleSaved?: (postId: string) => void;
  onRemoved: (postId: string) => void;
  detail?: boolean;
}) {
  const { width, fontScale } = useWindowDimensions();
  const compact = width / fontScale < 380;
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(post.text);
  const [overrideText, setOverrideText] = useState<{ source: string; value: string } | null>(null);
  const displayText = overrideText?.source === post.text ? overrideText.value : post.text;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reporting, setReporting] = useState(false);
  const [reportError, setReportError] = useState('');
  const [reportSuccess, setReportSuccess] = useState(false);
  const owner = post.author_id === userId;
  const author = socialAuthor(post);

  function closeReport() {
    setReportOpen(false);
    setReportReason('');
    setReportError('');
  }

  function startEdit() {
    setText(displayText);
    setError('');
    setEditing(true);
  }

  function cancelEdit() {
    setText(displayText);
    setError('');
    setEditing(false);
  }

  async function save() {
    if (!text.trim()) return;
    setBusy(true);
    setError('');
    try {
      await updateSocialPost(post.id, text, post.category);
      setOverrideText({ source: post.text, value: text.trim() });
      setEditing(false);
    } catch {
      setError('Couldn’t update this post.');
    } finally {
      setBusy(false);
    }
  }

  function confirmDelete() {
    setDeleteError('');
    setDeleteOpen(true);
  }

  async function deletePost() {
    setDeleteBusy(true);
    setDeleteError('');
    try {
      await deleteSocialPost(post.id);
      setDeleteOpen(false);
      onRemoved(post.id);
    } catch (reason) {
      if (reason instanceof AggregateError && reason.message.includes('post was deleted')) {
        setDeleteOpen(false);
        onRemoved(post.id);
      } else {
        setDeleteError('Couldn’t delete this post. Try again.');
      }
    } finally {
      setDeleteBusy(false);
    }
  }

  async function submitReport() {
    if (reportReason.trim().length < 3) return;
    setReporting(true);
    setReportError('');
    try {
      await reportSocialPost(post.id, userId, reportReason);
      closeReport();
      setReportSuccess(true);
    } catch (reason) {
      const code = reason && typeof reason === 'object' && 'code' in reason ? reason.code : '';
      setReportError(
        code === '23505'
          ? 'You have already reported this post.'
          : 'Couldn’t submit the report. Try again.',
      );
    } finally {
      setReporting(false);
    }
  }

  const time = new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(post.created_at));

  return (
    <View className="rounded-card border border-line bg-white px-3 pb-1 pt-3.5">
      <View className="mb-3 flex-row items-center gap-2.5 px-1">
        <Avatar person={author} />
        <View className="flex-1 gap-0.5">
          <Copy variant="label">{author.name}</Copy>
          <Copy variant="small" tone="muted">
            {author.username ? `@${author.username} · ` : ''}{post.neighbourhood} · {time}
          </Copy>
        </View>
        {!compact && <CategoryBadge category={post.category} />}
      </View>
      {!!post.image_url && (
        <ActivityPhoto
          label="Activity"
          before={post.before_image_url ? { uri: post.before_image_url } : undefined}
          after={{ uri: post.image_url }}
        />
      )}
      {editing ? (
        <View className="gap-2 px-1 pt-3">
          <TextInput
            accessibilityLabel="Edit post"
            value={text}
            onChangeText={setText}
            maxLength={500}
            multiline
            className="min-h-28 rounded-control border border-line p-3 text-ink"
            style={{ fontFamily: fonts.regular, fontSize: 16 }}
          />
          <View className="flex-row gap-2">
            <View className="flex-1">
              <Button secondary label="Cancel" disabled={busy} onPress={cancelEdit} />
            </View>
            <View className="flex-1">
              <Button label="Save" busy={busy} disabled={!text.trim()} onPress={() => void save()} />
            </View>
          </View>
        </View>
      ) : (
        <View className="gap-2 px-1 pt-3">
          {compact && <CategoryBadge category={post.category} />}
          <Copy>{displayText}</Copy>
        </View>
      )}
      {error ? <Copy tone="danger" variant="small">{error}</Copy> : null}
      {reportSuccess ? (
        <Copy accessibilityRole="status" tone="forest" variant="small">
          Report submitted. Thanks for helping keep StreetRoots safe.
        </Copy>
      ) : null}
      <View className="-mx-1 mt-0.5 flex-row items-center gap-1.5">
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: liked }}
          accessibilityLabel={liked ? 'Unlike post' : 'Like post'}
          onPress={() => onToggleLike(post.id)}
          className="min-h-target min-w-target flex-row items-center justify-center gap-1.5 px-2 active:opacity-60"
        >
          <Heart size={22} strokeWidth={1.85} color={colors.ink} fill={liked ? colors.forest : 'none'} />
          <Copy variant="button">{post.like_count}</Copy>
        </Pressable>
        {!detail && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="View comments"
            onPress={() => router.push({ pathname: '/posts/[id]', params: { id: post.id } })}
            className="min-h-target min-w-target flex-row items-center justify-center gap-1.5 px-2"
          >
            <MessageCircle size={22} color={colors.ink} />
            <Copy variant="button">{post.comment_count}</Copy>
          </Pressable>
        )}
        <View className="flex-1" />
        {owner ? (
          <>
            <Pressable accessibilityRole="button" accessibilityLabel="Edit post" onPress={() => (editing ? cancelEdit() : startEdit())} className="min-h-target min-w-target items-center justify-center">
              <Pencil size={20} color={colors.ink} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Delete post" onPress={confirmDelete} className="min-h-target min-w-target items-center justify-center">
              <Trash2 size={20} color={colors.danger} />
            </Pressable>
          </>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Report post"
            onPress={() => setReportOpen(true)}
            className="min-h-target items-center justify-center px-2"
          >
            <Copy variant="small" tone="muted">Report</Copy>
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: saved }}
          accessibilityLabel={saved ? 'Remove saved post' : 'Save post'}
          onPress={() => onToggleSaved?.(post.id)}
          disabled={!onToggleSaved}
          className="min-h-target min-w-target items-center justify-center"
        >
          <Bookmark size={20} color={saved ? colors.forest : colors.muted} fill={saved ? colors.forest : 'none'} />
        </Pressable>
      </View>
      <ConfirmDialog
        visible={deleteOpen}
        title="Delete post?"
        message="This permanently removes the post and its comments."
        confirmLabel="Delete post"
        busy={deleteBusy}
        error={deleteError}
        onConfirm={() => void deletePost()}
        onCancel={() => setDeleteOpen(false)}
      />
      <AppDialog
        visible={reportOpen}
        onClose={closeReport}
      >
        <Copy variant="heading">Report post</Copy>
        <Copy tone="muted">Tell us briefly why this post should be reviewed.</Copy>
        <TextInput
          accessibilityLabel="Reason for reporting"
          value={reportReason}
          onChangeText={setReportReason}
          maxLength={300}
          multiline
          autoFocus
          placeholder="Describe the concern"
          placeholderTextColor={colors.muted}
          className="min-h-24 rounded-control border border-line p-3 text-ink"
          style={{ fontFamily: fonts.regular, fontSize: 16 }}
        />
        {!!reportError && <Copy accessibilityRole="alert" tone="danger">{reportError}</Copy>}
        <View className="flex-row gap-2 pt-1">
          <View className="flex-1">
            <Button secondary label="Cancel" disabled={reporting} onPress={closeReport} />
          </View>
          <View className="flex-1">
            <Button
              label="Submit report"
              busy={reporting}
              disabled={reportReason.trim().length < 3}
              onPress={() => void submitReport()}
            />
          </View>
        </View>
      </AppDialog>
    </View>
  );
}
