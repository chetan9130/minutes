"use client";

import { formatDistanceToNow } from "date-fns";

import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";

import { useConversations } from "../hooks/use-conversations";

import { Id } from "../../../../convex/_generated/dataModel";

interface PastConversationsDialogProps {
  projectId: Id<"projects">;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (conversationId: Id<"conversations">) => void;
};

export const PastConversationsDialog = ({
  projectId,
  open,
  onOpenChange,
  onSelect,
}: PastConversationsDialogProps) => {
  const conversations = useConversations(projectId);

  const handleSelect = (conversationId: Id<"conversations">) => {
    onSelect(conversationId);
    onOpenChange(false);
  };

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Past Conversations"
      description="Search and select a past conversation"
      className="batcave-theme bg-surface-container border border-surface-bright text-on-surface rounded-md font-body-md max-w-md"
    >
      <CommandInput placeholder="Search conversations..." className="text-on-surface placeholder:text-on-surface-variant/40" />
      <CommandList className="border-t border-surface-bright mt-1">
        <CommandEmpty className="text-secondary font-label-md py-6 text-center">No conversations found.</CommandEmpty>
        <CommandGroup heading="Conversations" className="text-secondary font-label-md uppercase tracking-wider">
          {conversations?.map((conversation) => (
            <CommandItem
              key={conversation._id}
              value={`${conversation.title}-${conversation._id}`}
              onSelect={() => handleSelect(conversation._id)}
              className="text-secondary hover:text-primary hover:bg-surface-container-high data-selected:bg-surface-container-high data-selected:text-primary transition-all font-body-md py-2 px-3 border-b border-surface-bright/20 last:border-0 cursor-pointer flex flex-col items-start gap-1"
            >
              <span className="text-sm font-medium">{conversation.title}</span>
              <span className="text-xs text-on-surface-variant/60 font-label-md">
                {formatDistanceToNow(conversation._creationTime, {
                  addSuffix: true,
                })}
              </span>
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
};