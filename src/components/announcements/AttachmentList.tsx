import { useState } from 'react';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as WebBrowser from 'expo-web-browser';
import { Platform, Text, View } from 'react-native';
import { errorMessage } from '../../lib/campus';
import type { Attachment } from '../../lib/database.types';
import { supabase } from '../../lib/supabase';
import { FormMessage, Submit, formStyles } from '../ui/Form';

type AttachmentItem = {
  id: string;
  file_name: string;
  file_url: string;
  file_size_bytes?: number | null;
  mime_type?: string | null;
};

export function AttachmentList({ attachments, title = 'Attachments' }: { attachments: AttachmentItem[]; title?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function urlFor(path: string) {
    const url = /^https?:\/\//i.test(path) ? path : supabase.storage.from('campus-attachments').getPublicUrl(path).data.publicUrl;
    if (new URL(url).protocol !== 'https:' && !/^http:\/\/(localhost|127\.0\.0\.1)([:/]|$)/.test(url)) {
      throw new Error('This attachment URL is invalid.');
    }
    return url;
  }

  async function open(attachment: AttachmentItem, share: boolean) {
    setBusy(true);
    setError('');
    let file: File | undefined;
    try {
      const url = urlFor(attachment.file_url);
      if (!share || !(await Sharing.isAvailableAsync())) {
        await WebBrowser.openBrowserAsync(url);
        return;
      }
      const name = attachment.file_name.replace(/[^a-zA-Z0-9._-]/g, '_');
      file = new File(Paths.cache, attachment.id + '-' + name);
      await File.downloadFileAsync(url, file, { idempotent: true });
      await Sharing.shareAsync(file.uri, { mimeType: attachment.mime_type ?? undefined });
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      try { if (file?.exists) file.delete(); } catch { /* Cache is disposable. */ }
      setBusy(false);
    }
  }

  return (
    <View style={formStyles.panel}>
      <Text style={formStyles.subheading}>{title}</Text>
      {!attachments.length && <FormMessage message="No attachments." />}
      {attachments.map((attachment) => <View key={attachment.id} style={{ gap: 8 }}>
        <Text style={formStyles.label}>{attachment.file_name}</Text>
        <Submit label="Open attachment" disabled={busy} onPress={() => void open(attachment, false)} />
        {Platform.OS !== 'web' && <Submit label="Download / share" disabled={busy} onPress={() => void open(attachment, true)} />}
      </View>)}
      {error ? <FormMessage error message={error} /> : null}
    </View>
  );
}
