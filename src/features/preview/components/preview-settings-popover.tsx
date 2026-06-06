"use client";

import { z } from "zod";
import { useState } from "react";
import { useForm } from "@tanstack/react-form";
import { SettingsIcon } from "lucide-react";

import { useUpdateProjectSettings } from "@/features/projects/hooks/use-projects";

import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { Field, FieldLabel, FieldDescription } from "@/components/ui/field";

import { Doc, Id } from "../../../../convex/_generated/dataModel";

const formSchema = z.object({
  installCommand: z.string(),
  devCommand: z.string(),
});

interface PreviewSettingsPopoverProps {
  projectId: Id<"projects">;
  initialValues?: Doc<"projects">["settings"];
  onSave?: () => void;
};

export const PreviewSettingsPopover = ({
  projectId,
  initialValues,
  onSave,
}: PreviewSettingsPopoverProps) => {
  const [open, setOpen] = useState(false);
  const updateSettings = useUpdateProjectSettings();

  const form = useForm({
    defaultValues: {
      installCommand: initialValues?.installCommand ?? "",
      devCommand: initialValues?.devCommand ?? "",
    },
    validators: {
      onSubmit: formSchema,
    },
    onSubmit: async ({ value }) => {
      await updateSettings({
        id: projectId,
        settings: {
          installCommand: value.installCommand || undefined,
          devCommand: value.devCommand || undefined,
        },
      });
      setOpen(false);
      onSave?.();
    }
  });

  const handleOpenChange = (isOpen: boolean) => {
    if (isOpen) {
      form.reset({
        installCommand: initialValues?.installCommand ?? "",
        devCommand: initialValues?.devCommand ?? "",
      });
    }
    setOpen(isOpen);
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          size="sm"
          variant="ghost"
          className="h-full rounded-none text-secondary hover:text-primary hover:bg-surface-container-high transition-all"
          title="Preview settings"
        >
          <SettingsIcon className="size-3.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 batcave-theme bg-surface-container border border-surface-bright rounded-md text-on-surface shadow-2xl p-4 font-body-md" align="end">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            form.handleSubmit();
          }}
        >
          <div className="space-y-4">
            <div className="space-y-1 pb-2 border-b border-surface-bright">
              <h4 className="font-semibold text-sm text-primary font-headline-md tracking-wide">
                PREVIEW_SETTINGS
              </h4>
              <p className="text-xs text-secondary font-label-md">
                Configure build & execution environment options.
              </p>
            </div>
            <form.Field name="installCommand">
              {(field) => (
                <Field className="space-y-1">
                  <FieldLabel htmlFor={field.name} className="text-xs text-secondary font-label-md">
                    INSTALL_COMMAND
                  </FieldLabel>
                  <Input
                    id={field.name}
                    name={field.name}
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                    placeholder="npm install"
                    className="bg-[#0A0A0B] border border-surface-bright text-on-surface placeholder:text-on-surface-variant/40 focus:border-primary-container focus:ring-1 focus:ring-primary-container font-code-sm text-xs rounded-sm h-8 px-2.5 w-full"
                  />
                  <FieldDescription className="text-[10px] text-secondary/60 font-label-md">
                    Command executed to install project dependencies.
                  </FieldDescription>
                </Field>
              )}
            </form.Field>
            <form.Field name="devCommand">
              {(field) => (
                <Field className="space-y-1">
                  <FieldLabel htmlFor={field.name} className="text-xs text-secondary font-label-md">
                    START_COMMAND
                  </FieldLabel>
                  <Input
                    id={field.name}
                    name={field.name}
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                    placeholder="npm run dev"
                    className="bg-[#0A0A0B] border border-surface-bright text-on-surface placeholder:text-on-surface-variant/40 focus:border-primary-container focus:ring-1 focus:ring-primary-container font-code-sm text-xs rounded-sm h-8 px-2.5 w-full"
                  />
                  <FieldDescription className="text-[10px] text-secondary/60 font-label-md">
                    Command to start the development server.
                  </FieldDescription>
                </Field>
              )}
            </form.Field>
            <form.Subscribe
              selector={(state) => [state.canSubmit, state.isSubmitting]}
            >
              {([canSubmit, isSubmitting]) => (
                <Button
                  type="submit"
                  size="sm"
                  className="w-full bg-primary-container text-on-primary font-semibold hover:bg-primary-container/90 transition-all cursor-pointer font-label-md"
                  disabled={!canSubmit || isSubmitting}
                >
                  {isSubmitting ? "Saving..." : "Save Changes"}
                </Button>
              )}
            </form.Subscribe>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
};