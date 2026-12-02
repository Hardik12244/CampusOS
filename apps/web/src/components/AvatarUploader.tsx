"use client";

import { Camera, Trash2 } from "lucide-react";
import { useRef, useState, type ChangeEvent } from "react";
import { ApiClientError, apiRequest, type UserProfile } from "@/lib/api";
import { Avatar } from "./ui/Avatar";
import { Button } from "./ui/Button";
import { useToast } from "./ui/Toast";

interface AvatarUploaderProps {
  fullName: string;
  imageUrl: string | null;
  onProfileUpdated: (profile: UserProfile) => void;
}

const MAX_CLIENT_BYTES = 2 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export function AvatarUploader({ fullName, imageUrl, onProfileUpdated }: AvatarUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { showToast } = useToast();
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);

  async function handleFileSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (!ALLOWED_TYPES.has(file.type)) {
      showToast({
        tone: "error",
        title: "Unsupported file type",
        description: "Please upload a JPEG, PNG, or WebP image.",
      });
      return;
    }

    if (file.size > MAX_CLIENT_BYTES) {
      showToast({
        tone: "error",
        title: "File is too large",
        description: "Profile pictures must be 2 MB or smaller.",
      });
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("avatar", file);
      const data = await apiRequest<{ profile: UserProfile }>("/api/profiles/me/avatar", {
        method: "POST",
        formData,
      });
      onProfileUpdated(data.profile);
      showToast({
        tone: "success",
        title: "Profile picture updated",
      });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Upload failed",
        description:
          error instanceof ApiClientError ? error.message : "Could not upload profile picture.",
      });
    } finally {
      setUploading(false);
    }
  }

  async function handleRemove() {
    setRemoving(true);
    try {
      const data = await apiRequest<{ profile: UserProfile }>("/api/profiles/me/avatar", {
        method: "DELETE",
      });
      onProfileUpdated(data.profile);
      showToast({
        tone: "info",
        title: "Profile picture removed",
      });
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not remove picture",
        description: error instanceof ApiClientError ? error.message : "Please try again.",
      });
    } finally {
      setRemoving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 rounded-3xl border border-[#E7E5E0] bg-[#FAFAF8] p-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-4">
        <Avatar name={fullName} imageUrl={imageUrl} size="xl" />
        <div>
          <p className="text-sm font-semibold text-[#171717]">Profile photo</p>
          <p className="mt-0.5 text-xs leading-relaxed text-[#57534E]">
            JPEG, PNG, or WebP up to 2 MB. Shows across your student profile.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleFileSelected}
          className="sr-only"
          aria-label="Upload profile picture"
        />
        <Button
          variant="secondary"
          size="sm"
          loading={uploading}
          onClick={() => fileInputRef.current?.click()}
        >
          <Camera className="h-4 w-4" />
          {imageUrl ? "Replace photo" : "Upload photo"}
        </Button>

        {imageUrl && (
          <Button variant="danger" size="sm" loading={removing} onClick={() => void handleRemove()}>
            <Trash2 className="h-4 w-4" />
            Remove
          </Button>
        )}
      </div>
    </div>
  );
}
