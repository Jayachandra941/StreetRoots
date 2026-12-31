import { Flag } from 'lucide-react-native';
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Copy, IconButton } from '@/components/ui';
import { reportContent } from '@/services/supabase/moderation';
import { useAuth } from '@/state/AuthProvider';
import { colors, fonts, layout } from '@/theme/tokens.json';
import type { ReportKind } from '@/types/moderation';

export function ReasonDialog({
  title,
  description,
  label,
  onSubmit,
  onClose,
  destructive = false,
}: {
  title: string;
  description: string;
  label: string;
  onSubmit: (reason: string) => Promise<void>;
  onClose: () => void;
  destructive?: boolean;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const close = () => {
    if (!busy) onClose();
  };
  async function submit() {
    if (busy || reason.trim().length < 3) return;
    setBusy(true);
    setError('');
    try {
      await onSubmit(reason.trim());
    } catch (err) {
      const code = err && typeof err === 'object' && 'code' in err ? err.code : '';
      setError(
        code === '23505'
          ? 'This item was already submitted.'
          : code === '40001'
            ? 'The evidence changed. Cancel and review it again.'
            : code === '42501'
              ? 'You no longer have permission to do this. Refresh and try again.'
              : 'Could not confirm this change. Refresh before retrying.',
      );
      setBusy(false);
    }
  }
  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      <SafeAreaView style={{ flex: 1, backgroundColor: 'rgba(23,35,28,0.55)' }}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              flexGrow: 1,
              justifyContent: 'center',
              alignItems: 'center',
              padding: 18,
            }}
          >
            <View
              accessibilityViewIsModal
              className="w-full gap-3 rounded-card bg-white p-5"
              style={{ maxWidth: layout.contentMax }}
            >
              <Copy variant="heading">{title}</Copy>
              <Copy tone="muted">{description}</Copy>
              <TextInput
                accessibilityLabel="Reason"
                value={reason}
                onChangeText={setReason}
                autoFocus
                editable={!busy}
                multiline
                maxLength={300}
                placeholder="Give a reason (3–300 characters)"
                placeholderTextColor={colors.muted}
                textAlignVertical="top"
                className="min-h-24 rounded-control border border-line p-3 text-ink"
                style={{ fontFamily: fonts.regular, fontSize: 16, maxHeight: 150 }}
              />
              {!!error && (
                <Copy accessibilityRole="alert" tone="danger">
                  {error}
                </Copy>
              )}
              <Button
                label={label}
                busy={busy}
                destructive={destructive}
                disabled={reason.trim().length < 3}
                onPress={() => void submit()}
              />
              <Button secondary label="Cancel" disabled={busy} onPress={close} />
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

export function ReportButton({
  kind,
  id,
  compact = false,
}: {
  kind: ReportKind;
  id: string;
  compact?: boolean;
}) {
  const { access } = useAuth();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  if (access.stage !== 'ready' || !access.moderation) return null;
  if (sent)
    return (
      <Copy variant="small" tone="forest" accessibilityLiveRegion="polite">
        Reported
      </Copy>
    );
  const label = 'Report ' + kind;
  return (
    <>
      {compact ? (
        <IconButton icon={Flag} label={label} onPress={() => setOpen(true)} />
      ) : (
        <Button secondary icon={Flag} label={label} onPress={() => setOpen(true)} />
      )}
      {open && (
        <ReasonDialog
          title={label}
          label="Submit report"
          onClose={() => setOpen(false)}
          description={
            kind === 'message'
              ? 'Staff may review this message and its photo. The rest of your conversation stays private.'
              : 'Describe what happened. Your report goes to the moderation team.'
          }
          onSubmit={async (reason) => {
            await reportContent(kind, id, reason);
            setSent(true);
            setOpen(false);
          }}
        />
      )}
    </>
  );
}
