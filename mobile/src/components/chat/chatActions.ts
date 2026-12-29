import { Alert } from "react-native";
import * as Haptics from "expo-haptics";

/**
 * Shared chat rename/delete entry points used by the chat header and the
 * Chats tab (web parity: sidebar row hover actions + ChatView session menu).
 * Rename opens a modal and delete opens a confirm alert, so both wait for the
 * action sheet to finish dismissing — Android drops a modal/alert opened while
 * another Alert is still closing.
 */
export const afterSheet = (fn: () => void) => () => {
  setTimeout(fn, 250);
};

export function showChatTitleActions({
  title,
  onRename,
  onDelete,
}: {
  title: string;
  onRename: () => void;
  onDelete: () => void;
}) {
  Alert.alert(title, undefined, [
    { text: "Rename chat", onPress: afterSheet(onRename) },
    { text: "Delete chat", style: "destructive", onPress: afterSheet(onDelete) },
    { text: "Cancel", style: "cancel" },
  ]);
}

export function confirmDeleteChat({
  title,
  onDelete,
}: {
  title: string;
  onDelete: () => void;
}) {
  Alert.alert(
    "Delete chat?",
    `This will permanently remove “${title}” and all its messages.`,
    [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
          onDelete();
        },
      },
    ],
  );
}
