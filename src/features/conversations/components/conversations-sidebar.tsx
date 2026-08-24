"use client";

import ky from "ky";
import { toast } from "sonner";
import { useState } from "react";
import { useAuth, SignInButton } from "@clerk/nextjs";
import { 
  BotIcon,
  CopyIcon, 
  HistoryIcon, 
  LoaderIcon, 
  PanelRightClose,
  PlusIcon,
  SparklesIcon,
  UserIcon
} from "lucide-react";

import { cn } from "@/lib/utils";
import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import {
  Message,
  MessageContent,
  MessageResponse,
  MessageActions,
  MessageAction,
} from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputBody,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
  type PromptInputMessage,
} from "@/components/ai-elements/prompt-input";
import { Button } from "@/components/ui/button";

import {
  useConversation,
  useConversations,
  useCreateConversation,
  useMessages,
} from "../hooks/use-conversations";

import { Id } from "../../../../convex/_generated/dataModel";
import { DEFAULT_CONVERSATION_TITLE } from "../constants";
import { PastConversationsDialog } from "./past-conversations-dialog";
import { ThinkingProcess } from "./thinking-process";

interface ConversationSidebarProps {
  projectId: Id<"projects">;
  onClose?: () => void;
}

export const ConversationSidebar = ({
  projectId,
  onClose,
}: ConversationSidebarProps) => {
  const { isSignedIn } = useAuth();
  const [input, setInput] = useState("");
  const [
    selectedConversationId,
    setSelectedConversationId,
  ] = useState<Id<"conversations"> | null>(null);
  const [
    pastConversationsOpen,
    setPastConversationsOpen
  ] = useState(false);

  const createConversation = useCreateConversation();
  const conversations = useConversations(projectId);

  const activeConversationId =
    selectedConversationId ?? conversations?.[0]?._id ?? null;

  const activeConversation = useConversation(activeConversationId);
  const conversationMessages = useMessages(activeConversationId);

  // Check if any message is currently processing
  const isProcessing = conversationMessages?.some(
    (msg) => msg.status === "processing"
  );

  const handleCancel = async () => {
    try {
      await ky.post("/api/messages/cancel", {
        json: { projectId },
      });
    } catch {
      toast.error("Unable to cancel request");
    }
  };

  const handleCreateConversation = async () => {
    try {
      const newConversationId = await createConversation({
        projectId,
        title: DEFAULT_CONVERSATION_TITLE,
      });
      setSelectedConversationId(newConversationId);
      return newConversationId;
    } catch {
      toast.error("Unable to create new conversation");
      return null;
    }
  };

  const handleSubmit = async (message: PromptInputMessage) => {
    if (isProcessing && !message.text) {
      await handleCancel();
      setInput("");
      return;
    }

    let conversationId = activeConversationId;

    if (!conversationId) {
      conversationId = await handleCreateConversation();
      if (!conversationId) {
        return;
      }
    }

    try {
      await ky.post("/api/messages", {
        json: {
          conversationId,
          message: message.text,
        },
      });
    } catch {
      toast.error("Message failed to send");
    }

    setInput("");
  };

  return (
    <>
      <PastConversationsDialog
        projectId={projectId}
        open={pastConversationsOpen}
        onOpenChange={setPastConversationsOpen}
        onSelect={setSelectedConversationId}
      />
      <div className="batcave-theme flex flex-col h-full bg-surface-container-lowest text-on-surface border-l border-surface-bright select-none w-full">
        {/* Header */}
        <div className="h-8.75 flex items-center justify-between border-b border-surface-bright bg-surface px-3">
          <div className="text-sm truncate pl-1 font-label-md text-label-md text-primary uppercase tracking-wider">
            {activeConversation?.title ?? DEFAULT_CONVERSATION_TITLE}
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              size="icon-xs"
              variant="highlight"
              onClick={() => setPastConversationsOpen(true)}
              title="Chat History"
              className="border border-surface-bright text-secondary hover:text-primary hover:bg-surface-container-high cursor-pointer transition-all"
            >
              <HistoryIcon className="size-3.5" />
            </Button>
            <Button
              size="icon-xs"
              variant="highlight"
              onClick={handleCreateConversation}
              title="New Chat"
              className="border border-surface-bright text-secondary hover:text-primary hover:bg-surface-container-high cursor-pointer transition-all"
            >
              <PlusIcon className="size-3.5" />
            </Button>
            {onClose && (
              <Button
                size="icon-xs"
                variant="highlight"
                onClick={onClose}
                title="Close AI Chat (Ctrl+B)"
                className="border border-surface-bright text-secondary hover:text-primary hover:bg-surface-container-high cursor-pointer transition-all"
              >
                <PanelRightClose className="size-3.5" />
              </Button>
            )}
          </div>
        </div>

        {/* Conversation List */}
        <Conversation className="flex-1 bg-[#0A0A0B] p-3 overflow-y-auto space-y-3">
          <ConversationContent>
            {conversationMessages?.map((message, messageIndex) => (
              <Message
                key={message._id}
                from={message.role}
                className={cn(
                  "p-3 rounded-lg mb-3 border transition-all",
                  message.role === "user"
                    ? "bg-gradient-to-br from-[#1b1c24] via-[#161720] to-[#12131a] border-blue-500/30 shadow-[0_2px_8px_rgba(0,0,0,0.4)] text-[#f0f4ff]"
                    : "bg-[#111114] border-surface-bright/70 shadow-sm text-on-surface"
                )}
              >
                {/* Header label for each message */}
                <div className="flex items-center justify-between mb-1.5 pb-1 border-b border-surface-bright/30">
                  <div className="flex items-center gap-1.5">
                    {message.role === "user" ? (
                      <>
                        <div className="flex items-center justify-center size-4 rounded bg-blue-500/20 text-blue-400">
                          <UserIcon className="size-2.5" />
                        </div>
                        <span className="text-[10px] font-mono font-bold tracking-wider text-blue-400 uppercase">
                          You
                        </span>
                      </>
                    ) : (
                      <>
                        <div className="flex items-center justify-center size-4 rounded bg-primary/20 text-[#ffd700]">
                          <SparklesIcon className="size-2.5 text-[#ffd700]" />
                        </div>
                        <span className="text-[10px] font-mono font-bold tracking-wider text-[#ffd700] uppercase">
                          Minutes AI
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <MessageContent className="text-code-sm font-code-sm leading-relaxed">
                  {message.status === "processing" ? (
                    <ThinkingProcess onCancel={handleCancel} />
                  ) : message.status === "cancelled" ? (
                    <div className="flex items-center gap-2 py-1 text-secondary opacity-70 italic text-xs font-mono">
                      <span>Request was cancelled</span>
                    </div>
                  ) : (
                    <MessageResponse 
                      className={cn(
                        "whitespace-pre-wrap select-text",
                        message.role === "user" ? "text-slate-100 font-sans text-xs sm:text-sm font-medium" : "text-on-surface"
                      )}
                    >
                      {message.content}
                    </MessageResponse>
                  )}
                </MessageContent>

                {message.role === "assistant" &&
                  message.status === "completed" &&
                  messageIndex === (conversationMessages?.length ?? 0) - 1 && (
                    <MessageActions className="mt-2 pt-1 border-t border-surface-bright/30">
                      <MessageAction
                        onClick={() => {
                          navigator.clipboard.writeText(message.content);
                          toast.success("Copied to clipboard");
                        }}
                        label="Copy response"
                        className="text-secondary hover:text-primary transition-colors cursor-pointer text-xs"
                      >
                        <CopyIcon className="size-3 mr-1" />
                        <span className="text-[11px] font-mono">Copy</span>
                      </MessageAction>
                    </MessageActions>
                  )
                }
              </Message>
            ))}
          </ConversationContent>
          <ConversationScrollButton />
        </Conversation>

        {/* Text Prompt Input area */}
        <div className="p-3 bg-[#000000] border-t border-surface-bright">
          {!isSignedIn ? (
            <div className="flex flex-col items-center justify-center p-3 text-center gap-2.5 bg-surface-container-low border border-surface-bright rounded-none">
              <div className="flex items-center gap-1.5 text-xs text-[#ffd700] font-mono">
                <SparklesIcon className="size-3.5 text-[#ffd700]" />
                <span>Sign in to chat with Minutes AI</span>
              </div>
              <p className="text-[11px] text-muted-foreground font-sans leading-relaxed">
                Log in to instruct the AI agent to edit files, execute tools, and build code.
              </p>
              <SignInButton mode="modal">
                <Button
                  size="sm"
                  className="w-full bg-primary-container text-on-primary hover:opacity-90 font-label-md text-label-md py-1.5 cursor-pointer transition-all shadow-md rounded-none glow-hover"
                >
                  Sign In to Use AI Agent
                </Button>
              </SignInButton>
            </div>
          ) : (
            <PromptInput 
              onSubmit={handleSubmit}
              className="mt-2"
            >
              <PromptInputBody className="bg-surface-container-low border border-surface-bright rounded-none focus-within:border-primary-container transition-all">
                <PromptInputTextarea
                  placeholder="Ask Minutes to do anything..."
                  onChange={(e) => setInput(e.target.value)}
                  value={input}
                  disabled={isProcessing}
                  className="bg-transparent text-on-surface placeholder:text-outline/30 border-none outline-none font-code-sm text-code-sm resize-none focus:ring-0 focus:border-none p-2 w-full"
                />
              </PromptInputBody>
              <PromptInputFooter className="flex items-center justify-between mt-2">
                <PromptInputTools />
                <PromptInputSubmit
                  disabled={isProcessing ? false : !input}
                  status={isProcessing ? "streaming" : undefined}
                  className="bg-primary-container text-on-primary hover:opacity-90 px-4 py-1.5 font-label-md text-label-md rounded-none glow-hover transition-all cursor-pointer"
                />
              </PromptInputFooter>
            </PromptInput>
          )}
        </div>
      </div>
    </>
  );
};