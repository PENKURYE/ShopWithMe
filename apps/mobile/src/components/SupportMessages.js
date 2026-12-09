import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { radii } from '../theme';
import { usePreferences, useThemedStyles } from '../context/PreferencesContext';

// shortcut: attachments show their name only; opening them needs an authenticated download, add with a file viewer later.
function AttachmentNames({ attachments }) {
  const styles = useThemedStyles(createStyles);
  if (!attachments?.length) return null;
  return attachments.map((attachment) => <Text key={attachment.id} style={styles.attachment}>📎 {attachment.fileName}</Text>);
}

// A ticket's messages, with the reader's own on the right. Used by the buyer and the seller conversation screens.
export default function SupportMessages({ ticket, userId }) {
  const { type } = usePreferences();
  const styles = useThemedStyles(createStyles);
  return (
    <>
      {ticket.messages.map((item) => {
        const own = item.senderId === userId;
        return (
          <View key={item.id} style={[styles.bubble, own ? styles.own : styles.other]}>
            <Text style={type.label}>{item.sender?.fullName}</Text>
            <Text style={type.small}>{new Date(item.createdAt).toLocaleString()}</Text>
            <Text style={[type.body, styles.body]}>{item.body}</Text>
            <AttachmentNames attachments={item.attachments} />
          </View>
        );
      })}
      <AttachmentNames attachments={ticket.attachments} />
    </>
  );
}

const createStyles = (colors, type) => StyleSheet.create({
  bubble: { maxWidth: '86%', marginBottom: 10, padding: 12, gap: 2, borderRadius: radii.card, borderWidth: 1 },
  own: { alignSelf: 'flex-end', backgroundColor: colors.blueSoft, borderColor: colors.blueSoft },
  other: { alignSelf: 'flex-start', backgroundColor: colors.glassFill, borderColor: colors.glassBorder },
  body: { marginTop: 4 },
  attachment: { ...type.small, color: colors.quietText, marginTop: 4 },
});
