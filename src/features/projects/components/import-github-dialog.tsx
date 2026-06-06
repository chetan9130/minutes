import ky, { HTTPError } from "ky";
import { z } from "zod";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { useForm } from "@tanstack/react-form";
import { useClerk } from "@clerk/nextjs";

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
import { Field, FieldError, FieldLabel } from "@/components/ui/field";

import { Id } from "../../../../convex/_generated/dataModel";

const formSchema = z.object({
  url: z.url("Please enter a valid URL"),
});

interface ImportGithubDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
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

export const ImportGithubDialog = ({
  open,
  onOpenChange,
}: ImportGithubDialogProps) => {
  const router = useRouter();
  const { openUserProfile } = useClerk();

  const form = useForm({
    defaultValues: {
      url: "",
    },
    validators: {
      onSubmit: formSchema,
    },
    onSubmit: async ({ value }) => {
      try {
        const { projectId } = await ky
          .post("/api/github/import", {
            json: { url: value.url },
          })
          .json<{ 
            success: boolean; 
            projectId: Id<"projects">,
            eventId: string;
          }>()

        toast.success("Importing repository...");
        onOpenChange(false);
        form.reset();

        router.push(`/projects/${projectId}`);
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
            onOpenChange(false);
            return;
          }

          if (errorMessage.includes("GitHub not connected")) {
            toast.error("GitHub account not connected", {
              action: {
                label: "Connect",
                onClick: () => openUserProfile(),
              },
            });
            onOpenChange(false);
            return;
          }

          if (errorMessage.includes("Invalid GitHub URL")) {
            toast.error("Please enter a valid GitHub repository URL");
            return;
          }
        }
        toast.error("Unable to import repository. Please check the URL and try again");
      }
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="batcave-theme bg-surface-container border border-surface-bright rounded-md text-on-surface shadow-2xl p-6 font-body-md max-w-md">
        <DialogHeader className="space-y-1.5 pb-2 border-b border-surface-bright">
          <DialogTitle className="font-semibold text-base text-primary font-headline-md tracking-wide">IMPORT_FROM_GITHUB</DialogTitle>
          <DialogDescription className="text-xs text-secondary font-label-md">
            Enter a GitHub repository URL to import. A new project will be
            created with the repository contents.
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4 mt-4"
          onSubmit={(e) => {
            e.preventDefault();
            form.handleSubmit();
          }}
        >
          <form.Field name="url">
            {(field) => {
              const isInvalid =
                field.state.meta.isTouched && !field.state.meta.isValid;

              return (
                <Field data-invalid={isInvalid} className="space-y-1.5">
                  <FieldLabel htmlFor={field.name} className="text-xs text-secondary font-label-md">
                    REPOSITORY_URL
                  </FieldLabel>
                  <Input
                    id={field.name}
                    name={field.name}
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                    aria-invalid={isInvalid}
                    placeholder="https://github.com/owner/repo" className="bg-[#0A0A0B] border border-surface-bright text-on-surface placeholder:text-on-surface-variant/40 focus:border-primary-container focus:ring-1 focus:ring-primary-container font-code-sm text-xs rounded-sm h-9 px-3 w-full"
                  />
                  {isInvalid && <FieldError errors={field.state.meta.errors} className="text-xs text-error font-label-md" />}
                </Field>
              );
            }}
          </form.Field>
          <DialogFooter className="mt-6 flex items-center justify-end gap-2.5">
            <Button
              type="button"
              className="border border-surface-bright bg-surface text-secondary hover:text-primary hover:bg-surface-container-high transition-all cursor-pointer font-label-md text-xs h-8 px-4"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <form.Subscribe
              selector={(state) => [state.canSubmit, state.isSubmitting]}
            >
              {([canSubmit, isSubmitting]) => (
                <Button 
                  type="submit" className="bg-primary-container text-on-primary font-semibold hover:bg-primary-container/90 transition-all cursor-pointer font-label-md text-xs h-8 px-4"
                  disabled={!canSubmit || isSubmitting}
                >
                  {isSubmitting ? "Importing..." : "Import"}
                </Button>
              )}
            </form.Subscribe>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
