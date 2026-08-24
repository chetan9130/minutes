import React from "react";
import ky, { HTTPError } from "ky";
import { z } from "zod";
import { toast } from "sonner";
import { useForm } from "@tanstack/react-form";
import { useClerk, useAuth, SignInButton } from "@clerk/nextjs";
import { FaGithub } from "react-icons/fa";
import {
  CheckCheckIcon,
  CheckCircle2Icon,
  ExternalLinkIcon,
  LoaderIcon,
  XCircleIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

import { useProject } from "../hooks/use-projects";

import { Id } from "../../../../convex/_generated/dataModel";
import Link from "next/link";

const formSchema = z.object({
  repoName: z
    .string()
    .min(1, "Repository name is required")
    .max(100, "Repository name is too long")
    .regex(
      /^[a-zA-Z0-9._-]+$/,
      "Only alphanumeric characters, hyphens, underscores, and dots are allowed"
    ),
  visibility: z.enum(["public", "private"]),
  description: z.string().max(350, "Description is too long"),
});

interface ExportPopoverProps {
  projectId: Id<"projects">;
}

async function getHttpErrorMessage(error: HTTPError) {
  try {
    const body = await error.response.clone().json();
    if (
      body &&
      typeof body === "object" &&
      "error" in body &&
      typeof body.error === "string"
    ) {
      return body.error;
    }
  } catch {
    // Some Next.js errors are returned as HTML/plain text in development.
  }

  return error.message;
}

export const ExportPopover = ({ projectId }: ExportPopoverProps) => {
  const project = useProject(projectId);
  const [open, setOpen] = React.useState(false);
  const { openUserProfile } = useClerk();
  const { isSignedIn } = useAuth();

  const exportStatus = project?.exportStatus;
  const exportRepoUrl = project?.exportRepoUrl;

  const form = useForm({
    defaultValues: {
      repoName: project?.name?.replace(/[^a-zA-Z0-9._-]/g, "-") ?? "",
      visibility: "private" as "public" | "private",
      description: "",
    },
    validators: {
      onSubmit: formSchema,
    },
    onSubmit: async ({ value }) => {
      try {
        await ky
          .post("/api/github/export", {
            json: {
              projectId,
              repoName: value.repoName,
              visibility: value.visibility,
              description: value.description || undefined,
            },
          })

        toast.success("Export started...");
      } catch (error) {
        if (error instanceof HTTPError) {
          const errorMessage = await getHttpErrorMessage(error);

          if (errorMessage.includes("Pro plan required")) {
            toast.error("Upgrade to import repositories", {
              action: {
                label: "Upgrade",
                onClick: () => openUserProfile(),
              },
            });
            setOpen(false);
            return;
          }

          if (errorMessage.includes("GitHub not connected")) {
            toast.error("GitHub account not connected", {
              action: {
                label: "Connect",
                onClick: () => openUserProfile(),
              },
            });
            setOpen(false);
            return;
          }
        }
        toast.error("Unable to export repository");
      }
    },
  });

  const handleCancelExport = async () => {
    await ky.post("/api/github/export/cancel", {
      json: { projectId },
    });
  };

  const handleResetExport = async () => {
    await ky.post("/api/github/export/reset", {
      json: { projectId },
    });
    setOpen(false);
  };

  const renderContent = () => {
    if (!isSignedIn) {
      return (
        <div className="flex flex-col items-center gap-3 font-body-md text-on-surface text-center p-1">
          <FaGithub className="size-8 text-[#ffd700]" />
          <p className="text-sm font-semibold text-primary font-headline-md">Sign In Required</p>
          <p className="text-xs text-secondary font-label-md">
            Please sign in to your account to export this repository to GitHub.
          </p>
          <SignInButton mode="modal">
            <Button size="sm" className="w-full bg-primary-container text-on-primary font-semibold hover:bg-primary-container/90 transition-all cursor-pointer font-label-md text-xs h-8">
              Sign In to Export
            </Button>
          </SignInButton>
        </div>
      );
    }

    if (exportStatus === "exporting") {
      return (
        <div className="flex flex-col items-center gap-3 font-body-md text-on-surface">
          <LoaderIcon className="size-6 animate-spin text-primary-fixed-dim" />
          <p className="text-sm text-secondary font-label-md">
            Exporting to GitHub...
          </p>
          <Button
            size="sm"
            className="w-full border border-surface-bright bg-surface text-secondary hover:text-primary hover:bg-surface-container-high transition-all cursor-pointer font-label-md text-xs h-8"
           
            onClick={handleCancelExport}
          >
            Cancel
          </Button>
        </div>
      );
    }

    if (exportStatus === "completed" && exportRepoUrl) {
      return (
        <div className="flex flex-col items-center gap-3 font-body-md text-on-surface">
          <CheckCircle2Icon className="size-6 text-emerald-500" />
          <p className="text-sm font-semibold text-primary font-headline-md">Repository created</p>
          <p className="text-xs text-secondary text-center font-label-md">
            Your project has been exported to GitHub.
          </p>
          <div className="flex flex-col w-full gap-2">
            <Button size="sm" className="w-full bg-primary-container text-on-primary font-semibold hover:bg-primary-container/90 transition-all cursor-pointer font-label-md text-xs h-8" asChild>
              <Link href={exportRepoUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLinkIcon className="size-4 mr-1.5" />
                View on GitHub
              </Link>
            </Button>
            <Button
              size="sm"
              className="w-full border border-surface-bright bg-surface text-secondary hover:text-primary hover:bg-surface-container-high transition-all cursor-pointer font-label-md text-xs h-8"
              
              onClick={handleResetExport}
            >
              Close
            </Button>
          </div>
        </div>
      )
    }

    if (exportStatus === "failed") {
      return (
        <div className="flex flex-col items-center gap-3 font-body-md text-on-surface">
          <XCircleIcon className="size-6 text-rose-500" />
          <p className="text-sm font-semibold text-error font-headline-md">Unable to export</p>
          <p className="text-xs text-secondary text-center font-label-md">
            Something went wrong. Please try again.
          </p>
          <Button
            size="sm"
            className="w-full border border-surface-bright bg-surface text-secondary hover:text-primary hover:bg-surface-container-high transition-all cursor-pointer font-label-md text-xs h-8"
           
            onClick={handleResetExport}
          >
            Retry
          </Button>
        </div>
      );
    }

    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          form.handleSubmit();
        }}
      >
        <div className="space-y-4 text-on-surface font-body-md">
          <div className="space-y-1 pb-2 border-b border-surface-bright">
            <h4 className="font-semibold text-sm text-primary font-headline-md tracking-wide">EXPORT_TO_GITHUB</h4>
            <p className="text-xs text-secondary font-label-md">
              Export your project to a GitHub repository.
            </p>
          </div>
          <form.Field name="repoName">
            {(field) => {
              const isInvalid =
                field.state.meta.isTouched && !field.state.meta.isValid;

              return (
                <Field data-invalid={isInvalid} className="space-y-1.5">
                  <FieldLabel htmlFor={field.name} className="text-xs text-secondary font-label-md">
                    REPOSITORY_NAME
                  </FieldLabel>
                  <Input
                    id={field.name}
                    name={field.name}
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                    aria-invalid={isInvalid}
                    placeholder="my-project" className="bg-[#0A0A0B] border border-surface-bright text-on-surface placeholder:text-on-surface-variant/40 focus:border-primary-container focus:ring-1 focus:ring-primary-container font-code-sm text-xs rounded-sm h-8 px-2.5 w-full"
                  />
                  {isInvalid && <FieldError errors={field.state.meta.errors} className="text-xs text-error font-label-md" />}
                </Field>
              );
            }}
          </form.Field>

          <form.Field name="visibility">
            {(field) => {
              return (
                <Field className="space-y-1.5">
                  <FieldLabel htmlFor={field.name} className="text-xs text-secondary font-label-md">
                    VISIBILITY
                  </FieldLabel>
                  <Select
                    value={field.state.value}
                    onValueChange={(value: "public" | "private") =>
                      field.handleChange(value)
                    }
                  >
                    <SelectTrigger id={field.name} className="bg-[#0A0A0B] border border-surface-bright text-on-surface focus:border-primary-container focus:ring-1 focus:ring-primary-container font-code-sm text-xs rounded-sm h-8 px-3 w-full">
                      <SelectValue placeholder="Select visibility" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="private">Private</SelectItem>
                      <SelectItem value="public">Public</SelectItem>
                    </SelectContent>
                  </Select>
            
                </Field>
              );
            }}
          </form.Field>

          <form.Field name="description">
            {(field) => {
              const isInvalid =
                field.state.meta.isTouched && !field.state.meta.isValid;

              return (
                <Field data-invalid={isInvalid} className="space-y-1.5">
                  <FieldLabel htmlFor={field.name} className="text-xs text-secondary font-label-md">
                    DESCRIPTION
                  </FieldLabel>
                  <Textarea
                    id={field.name}
                    name={field.name}
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                    aria-invalid={isInvalid}
                    placeholder="A short description of your project" className="bg-[#0A0A0B] border border-surface-bright text-on-surface placeholder:text-on-surface-variant/40 focus:border-primary-container focus:ring-1 focus:ring-primary-container font-code-sm text-xs rounded-sm p-2.5 w-full resize-none"
                    rows={2}
                  />
                  {isInvalid && <FieldError errors={field.state.meta.errors} className="text-xs text-error font-label-md" />}
                </Field>
              );
            }}
          </form.Field>

          <form.Subscribe
            selector={(state) => [state.canSubmit, state.isSubmitting]}
          >
            {([canSubmit, isSubmitting]) => (
              <Button
                type="submit"
                size="sm"
                className="w-full bg-primary-container text-on-primary font-semibold hover:bg-primary-container/90 transition-all cursor-pointer font-label-md text-xs h-8"
                disabled={!canSubmit || isSubmitting}
              >
                {isSubmitting ? "Creating..." : "Create Repository"}
              </Button>
            )}
          </form.Subscribe>
        </div>
      </form>
    )
  };

  const getStatusIcon = () => {
    if (exportStatus === "exporting") {
      return <LoaderIcon className="size-3.5 animate-spin text-primary-fixed-dim" />;
    }
    if (exportStatus === "completed") {
      return <CheckCheckIcon className="size-3.5 text-emerald-500" />;
    }
    if (exportStatus === "failed") {
      return <XCircleIcon className="size-3.5 text-error" />;
    }
    return <FaGithub className="size-3.5 text-secondary" />;
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <div className="flex items-center gap-1.5 h-full px-3 cursor-pointer text-secondary hover:text-primary hover:bg-surface-container-high/40 transition-colors border-l border-surface-bright bg-surface-container-lowest font-body-md font-medium">
          {getStatusIcon()}
          <span className="text-sm">Export</span>
        </div>
      </PopoverTrigger>
      <PopoverContent className="w-80 batcave-theme bg-surface-container border border-surface-bright rounded-md text-on-surface shadow-2xl p-4 font-body-md" align="start">
        {renderContent()}
      </PopoverContent>
    </Popover>
  );
};
