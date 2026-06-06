"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import {
  adjectives,
  animals,
  colors as nameColors,
  uniqueNamesGenerator,
} from "unique-names-generator";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

import { useCreateProject } from "../hooks/use-projects";

interface CreateProjectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const CreateProjectDialog = ({
  open,
  onOpenChange,
}: CreateProjectDialogProps) => {
  const router = useRouter();
  const createProject = useCreateProject();
  const [name, setName] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    const finalName = name.trim()
      ? name.trim()
      : uniqueNamesGenerator({
          dictionaries: [adjectives, nameColors, animals],
          separator: "-",
          length: 3,
        });

    try {
      const id = await createProject({ name: finalName });
      toast.success(`Project "${finalName}" initialized.`);
      onOpenChange(false);
      setName("");
      router.push(`/projects/${id}`);
    } catch {
      toast.error("Failed to create project.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="batcave-theme bg-surface-container border border-surface-bright rounded-md text-on-surface shadow-2xl p-6 font-body-md max-w-md">
        <DialogHeader className="space-y-1.5 pb-2 border-b border-surface-bright">
          <DialogTitle className="font-semibold text-base text-primary font-headline-md tracking-wide">
            CREATE_NEW_PROJECT
          </DialogTitle>
          <DialogDescription className="text-xs text-secondary font-label-md">
            Enter a name for your new project. If left blank, a random unique name will be automatically generated.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 mt-4">
          <div className="space-y-1.5">
            <label htmlFor="projectName" className="text-xs text-secondary font-label-md block">
              PROJECT_NAME (OPTIONAL)
            </label>
            <Input
              id="projectName"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., my-awesome-project"
              disabled={isSubmitting}
              className="bg-[#0A0A0B] border border-surface-bright text-on-surface placeholder:text-on-surface-variant/40 focus:border-primary-container focus:ring-1 focus:ring-primary-container font-code-sm text-xs rounded-sm h-9 px-3 w-full"
            />
          </div>
          <DialogFooter className="mt-6 flex items-center justify-end gap-2.5">
            <Button
              type="button"
              disabled={isSubmitting}
              className="border border-surface-bright bg-surface text-secondary hover:text-primary hover:bg-surface-container-high transition-all cursor-pointer font-label-md text-xs h-8 px-4"
              onClick={() => {
                setName("");
                onOpenChange(false);
              }}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting}
              className="bg-primary-container text-on-primary font-semibold hover:bg-primary-container/90 transition-all cursor-pointer font-label-md text-xs h-8 px-4"
            >
              {isSubmitting ? "Creating..." : "Create"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
