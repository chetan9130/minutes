"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { useMutation } from "convex/react";
import {
  adjectives,
  animals,
  colors as nameColors,
  uniqueNamesGenerator,
} from "unique-names-generator";
import { 
  Smartphone, 
  Lock, 
  Cloud, 
  Component, 
  ShoppingCart, 
  MessageSquare, 
  Users, 
  Layout, 
  Database,
  ArrowRight,
  ArrowLeft,
  Tv
} from "lucide-react";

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
import { api } from "../../../../convex/_generated/api";

interface CreateProjectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const ANDROID_TEMPLATES = [
  {
    key: "empty_activity",
    name: "Empty Activity",
    description: "A single-activity template with a basic greeting.",
    category: "Basic",
    icon: Smartphone,
  },
  {
    key: "login_app",
    name: "Login Application",
    description: "A template with a complete Login form, validation, and dashboard.",
    category: "Authentication",
    icon: Lock,
  },
  {
    key: "firebase_auth",
    name: "Firebase Authentication",
    description: "Ready-to-use template with Firebase Auth integration structure (Kotlin only).",
    category: "Authentication",
    icon: Cloud,
  },
  {
    key: "mvvm_starter",
    name: "MVVM Starter Template",
    description: "Android Architecture Components starter kit with ViewModel (Kotlin only).",
    category: "Architecture",
    icon: Database,
  },
  {
    key: "compose_starter",
    name: "Compose Components Starter",
    description: "Demonstration app rendering modern Compose Material 3 components (Kotlin only).",
    category: "Compose",
    icon: Component,
  },
  {
    key: "ecommerce_starter",
    name: "E-Commerce Gallery",
    description: "Product catalog list showcasing product cards and cart mockups (Kotlin only).",
    category: "Templates",
    icon: ShoppingCart,
  },
  {
    key: "chat_app",
    name: "Real-time Chat App",
    description: "Bubble chat interface with typing indicators and text inputs (Kotlin only).",
    category: "Templates",
    icon: MessageSquare,
  },
  {
    key: "social_media",
    name: "Social Media Feed",
    description: "Feed layout with user profiles, posts, images, and likes (Kotlin only).",
    category: "Templates",
    icon: Users,
  },
  {
    key: "dashboard_app",
    name: "Visual Dashboard App",
    description: "Premium dashboard application rendering grid counters and metrics (Kotlin only).",
    category: "Templates",
    icon: Layout,
  },
];

export const CreateProjectDialog = ({
  open,
  onOpenChange,
}: CreateProjectDialogProps) => {
  const router = useRouter();
  const createProject = useCreateProject();
  const seedProjectFiles = useMutation(api.android.seedProjectFiles);
  const seedTemplates = useMutation(api.android.seedTemplates);

  const [step, setStep] = useState<1 | 2>(1);
  const [name, setName] = useState("");
  const [projectType, setProjectType] = useState<"web" | "android">("web");
  
  // Android Specific Wizard State
  const [language, setLanguage] = useState<"kotlin" | "java">("kotlin");
  const [selectedTemplate, setSelectedTemplate] = useState("empty_activity");
  const [packageName, setPackageName] = useState("com.example.minutesapp");

  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleNextStep = (e: React.FormEvent) => {
    e.preventDefault();
    if (projectType === "android") {
      setStep(2);
    } else {
      handleSubmit(e);
    }
  };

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
      // 1. Create the project object
      const id = await createProject({ 
        name: finalName,
        projectType: projectType 
      });

      // 2. If Android, seed project files with template structure
      if (projectType === "android") {
        // Ensure templates seeded
        await seedTemplates();
        
        await seedProjectFiles({
          projectId: id,
          templateKey: selectedTemplate,
          packageName: packageName.trim() || "com.example.minutesapp",
          language: language,
        });
      }

      toast.success(`Project "${finalName}" initialized successfully.`);
      onOpenChange(false);
      
      // Reset State
      setName("");
      setProjectType("web");
      setLanguage("kotlin");
      setSelectedTemplate("empty_activity");
      setPackageName("com.example.minutesapp");
      setStep(1);

      router.push(`/projects/${id}`);
    } catch (err) {
      console.error(err);
      toast.error("Failed to create project.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancel = () => {
    setName("");
    setProjectType("web");
    setLanguage("kotlin");
    setSelectedTemplate("empty_activity");
    setPackageName("com.example.minutesapp");
    setStep(1);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="batcave-theme bg-[#121214] border border-surface-bright rounded-md text-on-surface shadow-2xl p-6 font-body-md max-w-2xl">
        <DialogHeader className="space-y-1.5 pb-2 border-b border-surface-bright">
          <DialogTitle className="font-semibold text-base text-primary font-headline-md tracking-wide flex items-center gap-2">
            CREATE_NEW_PROJECT {step === 2 && <span className="text-secondary text-xs opacity-50">/ STEP_02_ANDROID_CONFIG</span>}
          </DialogTitle>
          <DialogDescription className="text-xs text-secondary font-label-md">
            {step === 1 
              ? "Initialize a new project workspace. Select project type to configure build runtimes."
              : "Configure your Android programming language, packages, and select a template."
            }
          </DialogDescription>
        </DialogHeader>

        {step === 1 ? (
          <form onSubmit={handleNextStep} className="space-y-6 mt-4 animate-fade-in">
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

            <div className="space-y-2">
              <label className="text-xs text-secondary font-label-md block">
                PROJECT_TYPE_SELECT
              </label>
              <div className="grid grid-cols-2 gap-4">
                <div
                  onClick={() => setProjectType("web")}
                  className={`border rounded-md p-4 cursor-pointer transition-all flex flex-col justify-between h-32 ${
                    projectType === "web"
                      ? "border-primary-container bg-primary-container/10 shadow-[0_0_15px_rgba(103,80,164,0.15)]"
                      : "border-surface-bright bg-surface hover:bg-surface-container-high"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <Tv className={`size-6 ${projectType === "web" ? "text-primary-container" : "text-secondary"}`} />
                    {projectType === "web" && (
                      <span className="text-[10px] bg-primary-container text-on-primary px-1.5 py-0.5 rounded font-bold tracking-wider">ACTIVE</span>
                    )}
                  </div>
                  <div>
                    <h4 className="font-bold text-sm text-primary">Web Application</h4>
                   
                  </div>
                </div>

                <div
                  onClick={() => setProjectType("android")}
                  className={`border rounded-md p-4 cursor-pointer transition-all flex flex-col justify-between h-32 ${
                    projectType === "android"
                      ? "border-primary-container bg-primary-container/10 shadow-[0_0_15px_rgba(103,80,164,0.15)]"
                      : "border-surface-bright bg-surface hover:bg-surface-container-high"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <Smartphone className={`size-6 ${projectType === "android" ? "text-primary-container" : "text-secondary"}`} />
                    {projectType === "android" && (
                      <span className="text-[10px] bg-primary-container text-on-primary px-1.5 py-0.5 rounded font-bold tracking-wider">ACTIVE</span>
                    )}
                  </div>
                  <div>
                    <h4 className="font-bold text-sm text-primary">Android Application</h4>
                    
                  </div>
                </div>
              </div>
            </div>

            <DialogFooter className="pt-2 border-t border-surface-bright flex items-center justify-end gap-2.5">
              <Button
                type="button"
                disabled={isSubmitting}
                className="border border-surface-bright bg-surface text-secondary hover:text-primary hover:bg-surface-container-high transition-all cursor-pointer font-label-md text-xs h-8 px-4"
                onClick={handleCancel}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isSubmitting}
                className="bg-primary-container text-on-primary font-semibold hover:bg-primary-container/90 transition-all cursor-pointer font-label-md text-xs h-8 px-4 flex items-center gap-1.5"
              >
                {projectType === "android" ? (
                  <>
                    Next
                    <ArrowRight className="size-3.5" />
                  </>
                ) : (
                  isSubmitting ? "Creating..." : "Create"
                )}
              </Button>
            </DialogFooter>
          </form>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 mt-4 animate-fade-in">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="packageName" className="text-xs text-secondary font-label-md block">
                  ANDROID_PACKAGE_NAME
                </label>
                <Input
                  id="packageName"
                  value={packageName}
                  onChange={(e) => setPackageName(e.target.value)}
                  placeholder="com.example.app"
                  required
                  disabled={isSubmitting}
                  className="bg-[#0A0A0B] border border-surface-bright text-on-surface placeholder:text-on-surface-variant/40 focus:border-primary-container focus:ring-1 focus:ring-primary-container font-code-sm text-xs rounded-sm h-9 px-3 w-full"
                />
              </div>

              {/* Language Selector */}
              <div className="space-y-1.5">
                <label className="text-xs text-secondary font-label-md block">
                  PROGRAMMING_LANGUAGE
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setLanguage("kotlin");
                    }}
                    className={`flex-1 py-1.5 border rounded-sm text-xs font-semibold cursor-pointer transition-all flex items-center justify-center gap-1 h-9 ${
                      language === "kotlin"
                        ? "border-primary-container bg-primary-container/10 text-primary shadow-[0_0_10px_rgba(103,80,164,0.1)]"
                        : "border-surface-bright bg-surface/50 text-secondary hover:text-primary"
                    }`}
                  >
                    <span>Kotlin</span>
                    <span className="text-[7px] bg-primary-container text-on-primary px-1 rounded font-bold leading-normal">REC</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLanguage("java");
                      // Default Java templates are empty_activity or login_app
                      if (selectedTemplate !== "empty_activity" && selectedTemplate !== "login_app") {
                        setSelectedTemplate("empty_activity");
                      }
                    }}
                    className={`flex-1 py-1.5 border rounded-sm text-xs font-semibold cursor-pointer transition-all flex items-center justify-center h-9 ${
                      language === "java"
                        ? "border-primary-container bg-primary-container/10 text-primary shadow-[0_0_10px_rgba(103,80,164,0.1)]"
                        : "border-surface-bright bg-surface/50 text-secondary hover:text-primary"
                    }`}
                  >
                    <span>Java</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs text-secondary font-label-md block">
                STARTER_TEMPLATES_GALLERY
              </label>
              <div className="grid grid-cols-2 gap-3 max-h-56 overflow-y-auto pr-1">
                {ANDROID_TEMPLATES.map((tpl) => {
                  const isComposeOnly = tpl.key !== "empty_activity" && tpl.key !== "login_app";
                  const isDisabled = language === "java" && isComposeOnly;
                  const Icon = tpl.icon;
                  return (
                    <div
                      key={tpl.key}
                      onClick={() => {
                        if (isDisabled) {
                          toast.error("This template requires Jetpack Compose. Switch to Kotlin to use it.");
                          return;
                        }
                        setSelectedTemplate(tpl.key);
                      }}
                      className={`border rounded p-3 transition-all flex items-start gap-3 relative ${
                        isDisabled 
                          ? "opacity-30 cursor-not-allowed border-surface-bright bg-black/10" 
                          : "cursor-pointer hover:bg-surface-container-high/40"
                      } ${
                        selectedTemplate === tpl.key && !isDisabled
                          ? "border-primary-container bg-primary-container/5 shadow-[0_0_10px_rgba(103,80,164,0.08)]"
                          : "border-surface-bright/60 bg-surface/40"
                      }`}
                    >
                      <div className={`p-2 rounded bg-surface-container border border-surface-bright ${
                        selectedTemplate === tpl.key && !isDisabled ? "text-primary-container" : "text-secondary"
                      }`}>
                        <Icon className="size-4" />
                      </div>
                      <div className="flex-1 min-w-0 pr-10">
                        <h5 className="font-bold text-xs text-primary truncate">{tpl.name}</h5>
                        <p className="text-[10px] text-secondary opacity-80 mt-0.5 leading-normal line-clamp-2">
                          {tpl.description}
                        </p>
                      </div>
                      {isComposeOnly && (
                        <span className="absolute top-2 right-2 text-[7px] bg-secondary-container/40 text-secondary px-1 py-0.5 rounded font-bold">KOTLIN ONLY</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <DialogFooter className="pt-2 border-t border-surface-bright flex items-center justify-end gap-2.5">
              <Button
                type="button"
                disabled={isSubmitting}
                className="border border-surface-bright bg-surface text-secondary hover:text-primary hover:bg-surface-container-high transition-all cursor-pointer font-label-md text-xs h-8 px-4 flex items-center gap-1.5"
                onClick={() => setStep(1)}
              >
                <ArrowLeft className="size-3.5" />
                Back
              </Button>
              <Button
                type="submit"
                disabled={isSubmitting}
                className="bg-primary-container text-on-primary font-semibold hover:bg-primary-container/90 transition-all cursor-pointer font-label-md text-xs h-8 px-4"
              >
                {isSubmitting ? "Bootstrapping..." : "Initialize Workspace"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
};
