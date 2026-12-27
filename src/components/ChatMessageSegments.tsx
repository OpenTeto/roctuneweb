"use client";

import React from "react";
import { AlignLeft } from "lucide-react";
import { CharacterCard } from "@/lib/appwrite/schema";
import { ChatBubbleSegment } from "@/lib/llm/config";
import {
  getSpeakerColorTheme,
  getSpeakerInitials,
} from "@/lib/chat/speakerColors";
import {
  getSideCharacterAvatar,
  SideCharacterAvatarMap,
} from "@/lib/chat/npcAvatars";
import { AvatarBadge, resolveAvatarColorHex } from "@/components/AvatarBadge";

export function renderActionText(text: string): React.ReactNode {
  if (!text.includes('"') && !text.includes("“")) return text;

  const parts = text.split(/("[^"\n]+"|“[^”\n]+”)/g);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (idx % 2 === 1) {
      return (
        <strong key={idx} className="not-italic font-semibold text-[#E4E4E7]">
          {part}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function renderDialogueText(text: string): React.ReactNode {
  if (!text.includes("*")) return text;

  const parts = text.split(/(\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <strong key={idx} className="not-italic font-semibold text-white">
          {part.slice(1, -1)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

interface ChatMessageSegmentsProps {
  segments: ChatBubbleSegment[];
  isUser: boolean;
  animateStreaming?: boolean;
  keyPrefix?: string;
}

export function ChatMessageSegments({
  segments,
  isUser,
  animateStreaming = false,
  keyPrefix = "",
}: ChatMessageSegmentsProps) {
  return (
    <>
      {segments.map((seg, sIdx) => {
        const key = `${keyPrefix}${sIdx}-${seg.kind}`;

        if (seg.kind === "action") {
          return (
            <div
              key={key}
              className={`${
                animateStreaming ? "ios-action-in " : ""
              }px-2 py-0.5 text-[13.5px] leading-relaxed italic text-[#A1A1AA] break-words`}
            >
              {renderActionText(seg.text)}
            </div>
          );
        }

        if (isUser || !seg.speaker) {
          return (
            <div
              key={key}
              className={`${
                animateStreaming && !isUser ? "ios-dialogue-bubble-in " : ""
              }rounded-[20px] px-4 py-2 text-[15px] leading-[1.45] tracking-[-0.012em] text-white break-words shadow-[inset_0_0.5px_0_rgba(255,255,255,0.08)] ${
                isUser
                  ? "rounded-br-[5px] bg-[#007AFF]"
                  : "rounded-bl-[5px] bg-[#262629]"
              }`}
            >
              {renderDialogueText(seg.text)}
            </div>
          );
        }

        const theme = getSpeakerColorTheme(seg.speaker);
        return (
          <div
            key={key}
            style={{
              backgroundColor: theme.bubbleBgHex,
              border: `1px solid ${theme.bubbleBorderHex}`,
            }}
            className={`${
              animateStreaming ? "ios-dialogue-bubble-in " : ""
            }rounded-[20px] rounded-bl-[5px] px-4 py-2 text-[15px] leading-[1.45] text-white break-words`}
          >
            {renderDialogueText(seg.text)}
          </div>
        );
      })}
    </>
  );
}

interface SegmentItem {
  seg: ChatBubbleSegment;
  animate: boolean;
  key: string;
}

type FlowRow =
  | {
      kind: "speaker_turn";
      speaker: string | null;
      isFirstRow: boolean;
      items: SegmentItem[];
    }
  | {
      kind: "narration";
      items: SegmentItem[];
    };

const MAIN_SPEAKER_KEY = "__main__";

function speakerKeyOf(speaker?: string | null): string {
  const clean = speaker?.trim().toLowerCase();
  return clean ? clean : MAIN_SPEAKER_KEY;
}

function mentionsCharacter(text: string, name: string | null | undefined): boolean {
  if (!name) return false;
  const clean = name
    .replace(/\s*\([^)]*\)\s*$/g, "")
    .replace(/\s+-\s+.*$/g, "")
    .trim();
  if (clean.length < 2) return false;
  const firstWord = clean.split(/\s+/)[0] || clean;
  const candidates = firstWord.length >= 2 && firstWord.toLowerCase() !== clean.toLowerCase()
    ? [clean, firstWord]
    : [clean];
  return candidates.some((cand) => {
    const escaped = cand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?:^|[^\\p{L}\\p{N}])${escaped}(?:[^\\p{L}\\p{N}]|$)`, "iu").test(text);
  });
}

function narrationBelongsToNpc(
  items: SegmentItem[],
  npcName: string,
  mainCharName: string
): boolean {
  if (items.some((i) => i.seg.isSceneNarrator)) return false;

  const combined = items.map((i) => i.seg.text).join(" ");
  const hasNpc = mentionsCharacter(combined, npcName);
  const hasMain = mentionsCharacter(combined, mainCharName);

  if (hasNpc && !hasMain) return true;
  if (!hasNpc && hasMain) return false;

  if (hasNpc && hasMain) {
    // Both names mentioned: assign to whichever appears first in the narration beat
    const escapedNpc = npcName.split(/\s+/)[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const escapedMain = mainCharName.split(/\s+/)[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const npcIdx = combined.search(new RegExp(`(?:^|[^\\p{L}\\p{N}])${escapedNpc}(?:[^\\p{L}\\p{N}]|$)`, "iu"));
    const mainIdx = combined.search(new RegExp(`(?:^|[^\\p{L}\\p{N}])${escapedMain}(?:[^\\p{L}\\p{N}]|$)`, "iu"));
    if (npcIdx === -1) return false;
    if (mainIdx === -1) return true;
    return npcIdx < mainIdx;
  }

  // Neither name is mentioned (e.g. "Sakura: *Leans forward.* \"Hi\"" -> "*Leans forward.*").
  // Short character action beats immediately preceding an NPC's line belong to that NPC.
  const wordCount = combined.trim().split(/\s+/).filter(Boolean).length;
  return wordCount <= 28;
}

function buildFlowRows(items: SegmentItem[], mainCharName: string): FlowRow[] {
  if (items.length === 0) return [];

  const rows: FlowRow[] = [];
  let activeSpeakerKey: string | null = null;
  let pendingNarration: SegmentItem[] = [];
  let currentTurn: Extract<FlowRow, { kind: "speaker_turn" }> | null = null;

  const flushAsNarratorRow = (narrItems: SegmentItem[]) => {
    if (narrItems.length === 0) return;
    rows.push({ kind: "narration", items: narrItems });
    // Break active speaker grouping after a detached scene narrator beat
    currentTurn = null;
    activeSpeakerKey = null;
  };

  for (const item of items) {
    if (item.seg.kind === "action") {
      if (item.seg.isSceneNarrator) {
        if (pendingNarration.length > 0) {
          flushAsNarratorRow(pendingNarration);
          pendingNarration = [];
        }
        flushAsNarratorRow([item]);
        continue;
      }
      pendingNarration.push(item);
      continue;
    }

    const nextSpeaker = item.seg.speaker?.trim() || null;
    const nextKey = speakerKeyOf(nextSpeaker);

    if (!currentTurn) {
      if (pendingNarration.length > 0 && nextSpeaker !== null) {
        if (narrationBelongsToNpc(pendingNarration, nextSpeaker, mainCharName)) {
          const npcTurn: Extract<FlowRow, { kind: "speaker_turn" }> = {
            kind: "speaker_turn",
            speaker: nextSpeaker,
            isFirstRow: rows.length === 0,
            items: [...pendingNarration, item],
          };
          pendingNarration = [];
          rows.push(npcTurn);
          currentTurn = npcTurn;
          activeSpeakerKey = nextKey;
        } else {
          rows.push({ kind: "narration", items: pendingNarration });
          pendingNarration = [];

          const npcTurn: Extract<FlowRow, { kind: "speaker_turn" }> = {
            kind: "speaker_turn",
            speaker: nextSpeaker,
            isFirstRow: false,
            items: [item],
          };
          rows.push(npcTurn);
          currentTurn = npcTurn;
          activeSpeakerKey = nextKey;
        }
      } else {
        const firstTurn: Extract<FlowRow, { kind: "speaker_turn" }> = {
          kind: "speaker_turn",
          speaker: nextSpeaker,
          isFirstRow: rows.length === 0,
          items: [...pendingNarration, item],
        };
        pendingNarration = [];
        rows.push(firstTurn);
        currentTurn = firstTurn;
        activeSpeakerKey = nextKey;
      }
      continue;
    }

    if (nextKey === activeSpeakerKey) {
      if (pendingNarration.length > 0) {
        currentTurn.items.push(...pendingNarration);
        pendingNarration = [];
      }
      currentTurn.items.push(item);
    } else {
      const attachPendingToNext =
        pendingNarration.length > 0 &&
        nextSpeaker !== null &&
        narrationBelongsToNpc(pendingNarration, nextSpeaker, mainCharName);
      if (pendingNarration.length > 0 && !attachPendingToNext) {
        rows.push({ kind: "narration", items: pendingNarration });
        pendingNarration = [];
      }
      const nextTurn: Extract<FlowRow, { kind: "speaker_turn" }> = {
        kind: "speaker_turn",
        speaker: nextSpeaker,
        isFirstRow: false,
        items: attachPendingToNext ? [...pendingNarration, item] : [item],
      };
      pendingNarration = [];
      rows.push(nextTurn);
      currentTurn = nextTurn;
      activeSpeakerKey = nextKey;
    }
  }

  if (pendingNarration.length > 0) {
    if (!currentTurn) {
      rows.push({
        kind: "narration",
        items: pendingNarration,
      });
    } else {
      rows.push({ kind: "narration", items: pendingNarration });
    }
  }

  return rows;
}

type TurnCard =
  | {
      kind: "card";
      outsideActions: SegmentItem[];
      inlineActions: SegmentItem[];
      dialogue: SegmentItem;
      key: string;
      animate: boolean;
    }
  | {
      kind: "actions_only";
      actions: SegmentItem[];
      key: string;
      animate: boolean;
    };

const SHORT_INLINE_ACTION_MAX_WORDS = 7;
const SHORT_INLINE_ACTION_MAX_CHARS = 56;

function isShortInlineAction(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > SHORT_INLINE_ACTION_MAX_CHARS) return false;
  return trimmed.split(/\s+/).length <= SHORT_INLINE_ACTION_MAX_WORDS;
}

/**
 * Keeps only crisp stage cues inside the dialogue bubble and places longer
 * action/narration beats directly above the bubble so bubbles stay compact.
 */
function groupTurnItemsIntoCards(items: SegmentItem[]): TurnCard[] {
  const cards: TurnCard[] = [];
  let pendingActions: SegmentItem[] = [];

  for (const item of items) {
    if (item.seg.kind === "action") {
      pendingActions.push(item);
    } else {
      const outsideActions: SegmentItem[] = [];
      const inlineActions: SegmentItem[] = [];

      if (pendingActions.length > 0) {
        const last = pendingActions[pendingActions.length - 1];
        if (isShortInlineAction(last.seg.text)) {
          outsideActions.push(...pendingActions.slice(0, -1));
          inlineActions.push(last);
        } else {
          outsideActions.push(...pendingActions);
        }
      }

      cards.push({
        kind: "card",
        outsideActions,
        inlineActions,
        dialogue: item,
        key: item.key,
        animate: item.animate || pendingActions.some((a) => a.animate),
      });
      pendingActions = [];
    }
  }

  if (pendingActions.length > 0) {
    cards.push({
      kind: "actions_only",
      actions: pendingActions,
      key: pendingActions[0].key,
      animate: pendingActions.some((a) => a.animate),
    });
  }

  return cards;
}

interface AssistantMessageFlowProps {
  segments: ChatBubbleSegment[];
  continuationSegments?: ChatBubbleSegment[];
  showContinueTyping?: boolean;
  showInitialTyping?: boolean;
  animateAll?: boolean;
  mainCharacter: Pick<
    CharacterCard,
    "name" | "avatarType" | "avatarValue" | "avatarColorHex"
  >;
  charName: string;
  sideCharacterAvatars?: SideCharacterAvatarMap;
  toolbar?: React.ReactNode;
  swipeKey?: string;
  swipeClassName?: string;
}

export function AssistantMessageFlow({
  segments,
  continuationSegments = [],
  showContinueTyping = false,
  showInitialTyping = false,
  animateAll = false,
  mainCharacter,
  charName,
  sideCharacterAvatars,
  toolbar,
  swipeKey,
  swipeClassName = "",
}: AssistantMessageFlowProps) {
  const combinedItems: SegmentItem[] = [
    ...segments.map((seg, idx) => ({
      seg,
      animate: animateAll,
      key: `seg-${idx}-${seg.kind}`,
    })),
    ...continuationSegments.map((seg, idx) => ({
      seg,
      animate: true,
      key: `cont-${idx}-${seg.kind}`,
    })),
  ];

  const rows = buildFlowRows(combinedItems, charName);
  const mainAvatarHex = resolveAvatarColorHex(
    mainCharacter.avatarColorHex,
    mainCharacter.name
  );

  if (rows.length === 0) {
    return (
      <div className="flex justify-start items-start gap-2.5">
        <div className="pt-5 shrink-0">
          <AvatarBadge character={mainCharacter} size="sm" />
        </div>
        <div className="flex flex-col items-start space-y-1.5 max-w-[85%] sm:max-w-[78%] min-w-0">
          <div className="flex items-center gap-3 px-1">
            <span className="text-[11px] font-medium text-[#8E8E93]">
              {charName}
            </span>
            {toolbar}
          </div>
          {showInitialTyping && (
            <div
              className="ios-bubble-in rounded-[20px] rounded-bl-[5px] bg-[#262629] px-4 py-3 inline-flex items-center gap-1.5"
              aria-label={`${charName} is typing`}
            >
              <span className="w-2 h-2 rounded-full bg-[#8E8E93] ios-typing-dot" />
              <span className="w-2 h-2 rounded-full bg-[#8E8E93] ios-typing-dot ios-typing-dot-2" />
              <span className="w-2 h-2 rounded-full bg-[#8E8E93] ios-typing-dot ios-typing-dot-3" />
            </div>
          )}
        </div>
      </div>
    );
  }

  const firstSpeakerRowIdx = rows.findIndex((r) => r.kind === "speaker_turn");
  const toolbarHostIdx = firstSpeakerRowIdx !== -1 ? firstSpeakerRowIdx : 0;

  return (
    <div key={swipeKey} className={`flex flex-col ${swipeClassName}`}>
      {rows.map((row, rIdx) => {
        if (row.kind === "narration") {
          return (
            <div
              key={`row-${rIdx}-narr`}
              className={`flex items-start gap-2.5 px-1 ${
                rIdx > 0 ? "my-2.5" : "mb-2"
              }`}
            >
              <AlignLeft
                className="w-3.5 h-3.5 text-[#636366] shrink-0 mt-[3px]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <div className="flex flex-col items-start space-y-1 flex-1 min-w-0">
                {rIdx === toolbarHostIdx && toolbar && (
                  <div className="flex items-center gap-3 pb-0.5">{toolbar}</div>
                )}
                {row.items.map((item) => (
                  <p
                    key={item.key}
                    className={`${
                      item.animate ? "ios-action-in " : ""
                    }text-[13.5px] leading-[1.5] italic text-[#98989F] break-words`}
                  >
                    {renderActionText(item.seg.text)}
                  </p>
                ))}
              </div>
            </div>
          );
        }

        const isNpc = row.speaker !== null;
        const theme = isNpc
          ? getSpeakerColorTheme(row.speaker!, mainAvatarHex)
          : null;
        const cards = groupTurnItemsIntoCards(row.items);

        return (
          <div
            key={`row-${rIdx}-${isNpc ? row.speaker : "main"}`}
            className={`flex justify-start items-start gap-2.5 ${
              rIdx > 0 ? "mt-2.5" : ""
            } ${animateAll && rIdx > 0 ? "ios-turn-in" : ""}`}
          >
            <div className="pt-5 shrink-0">
              {isNpc && theme ? (
                (() => {
                  const npcImg = getSideCharacterAvatar(
                    sideCharacterAvatars,
                    row.speaker
                  );
                  if (npcImg) {
                    return (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={npcImg}
                        alt={row.speaker!}
                        className="w-8 h-8 rounded-full object-cover shrink-0 select-none ring-1 ring-white/[0.12]"
                      />
                    );
                  }
                  return (
                    <div
                      style={{ background: theme.avatarGradient }}
                      className="w-8 h-8 rounded-full text-white text-xs font-semibold tracking-[-0.02em] flex items-center justify-center shrink-0 select-none shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]"
                      aria-hidden="true"
                    >
                      {getSpeakerInitials(row.speaker!)}
                    </div>
                  );
                })()
              ) : (
                <AvatarBadge character={mainCharacter} size="sm" />
              )}
            </div>

            <div className="flex flex-col items-start space-y-1.5 max-w-[85%] sm:max-w-[78%] min-w-0">
              <div className="flex items-center gap-3 px-1">
                {isNpc && theme ? (
                  <span
                    className="text-[11px] font-semibold"
                    style={{ color: theme.nameHex }}
                  >
                    {row.speaker}
                  </span>
                ) : (
                  <span className="text-[11px] font-medium text-[#8E8E93]">
                    {charName}
                  </span>
                )}
                {rIdx === toolbarHostIdx && toolbar}
              </div>

              {cards.map((card, cIdx) => {
                if (card.kind === "actions_only") {
                  return (
                    <div
                      key={card.key}
                      className={`${
                        card.animate ? "ios-action-in " : ""
                      }px-2 py-0.5 space-y-1`}
                    >
                      {card.actions.map((act) => (
                        <p
                          key={act.key}
                          className="text-[13.5px] leading-relaxed italic text-[#A1A1AA] break-words"
                        >
                          {renderActionText(act.seg.text)}
                        </p>
                      ))}
                    </div>
                  );
                }

                const hasOutsideActions = card.outsideActions.length > 0;
                const hasActionHeader = card.inlineActions.length > 0;
                const bubbleClass = `${
                  card.animate ? "ios-dialogue-bubble-in " : ""
                }rounded-[20px] rounded-bl-[5px] bg-[#262629] px-4 ${
                  hasActionHeader ? "py-2.5 space-y-1.5" : "py-2"
                } break-words shadow-[inset_0_0.5px_0_rgba(255,255,255,0.08)]`;

                if (!hasOutsideActions) {
                  return (
                    <div key={card.key} className={bubbleClass}>
                      {hasActionHeader && (
                        <div className="space-y-1">
                          {card.inlineActions.map((act) => (
                            <p
                              key={act.key}
                              className="text-[13px] leading-[1.45] italic text-[#A1A1AA]"
                            >
                              {renderActionText(act.seg.text)}
                            </p>
                          ))}
                        </div>
                      )}
                      <div className="text-[15px] leading-[1.45] tracking-[-0.012em] text-white">
                        {renderDialogueText(card.dialogue.seg.text)}
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={card.key}
                    className={`flex flex-col items-start space-y-1.5 max-w-full ${
                      cIdx > 0 ? "pt-1" : ""
                    }`}
                  >
                    <div
                      className={`${
                        card.animate ? "ios-action-in " : ""
                      }px-1 space-y-1`}
                    >
                      {card.outsideActions.map((act) => (
                        <p
                          key={act.key}
                          className="text-[13.5px] leading-[1.48] italic text-[#98989F] break-words"
                        >
                          {renderActionText(act.seg.text)}
                        </p>
                      ))}
                    </div>
                    <div className={bubbleClass}>
                      {hasActionHeader && (
                        <div className="space-y-1">
                          {card.inlineActions.map((act) => (
                            <p
                              key={act.key}
                              className="text-[13px] leading-[1.45] italic text-[#A1A1AA]"
                            >
                              {renderActionText(act.seg.text)}
                            </p>
                          ))}
                        </div>
                      )}
                      <div className="text-[15px] leading-[1.45] tracking-[-0.012em] text-white">
                        {renderDialogueText(card.dialogue.seg.text)}
                      </div>
                    </div>
                  </div>
                );
              })}

              {showContinueTyping && rIdx === rows.length - 1 && (
                <div
                  className="ios-bubble-in rounded-[20px] rounded-bl-[5px] bg-[#262629] px-4 py-3 inline-flex items-center gap-1.5"
                  aria-label={`${charName} is continuing`}
                >
                  <span className="w-2 h-2 rounded-full bg-[#8E8E93] ios-typing-dot" />
                  <span className="w-2 h-2 rounded-full bg-[#8E8E93] ios-typing-dot ios-typing-dot-2" />
                  <span className="w-2 h-2 rounded-full bg-[#8E8E93] ios-typing-dot ios-typing-dot-3" />
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
