"use client";

import Image from "next/image";
import { useEffect, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Check, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { mediaUrl } from "@/lib/media/url";
import { uploadUserImage } from "@/lib/media/user-upload-client";
import { USER_IMAGE_TYPES } from "@/lib/media/user-image-types";
import { useActionErrorMessage } from "@/lib/actions/use-action-error";
import { cn } from "@/lib/utils";

interface LibraryImage {
  id: string;
  name: string;
  path: string;
}

function readImages(data: unknown): LibraryImage[] {
  const list = typeof data === "object" && data !== null ? Reflect.get(data, "images") : null;
  if (!Array.isArray(list)) return [];
  return list.flatMap((item: unknown) => {
    if (typeof item !== "object" || item === null) return [];
    const id = Reflect.get(item, "id");
    const name = Reflect.get(item, "name");
    const path = Reflect.get(item, "path");
    const purpose = Reflect.get(item, "purpose");
    return typeof id === "string" && typeof path === "string" && purpose === "CONTENT"
      ? [{ id, path, name: typeof name === "string" ? name : path }]
      : [];
  });
}

/**
 * The user's own images (`GET /api/me/media`: never anyone else's) plus an upload. With
 * `requireAlt` the chosen image needs alternative text before it can be inserted.
 */
export function ImagePicker({
  open,
  onOpenChange,
  onPick,
  requireAlt,
  title,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (image: { path: string; alt: string }) => void;
  requireAlt: boolean;
  title: string;
}) {
  const t = useTranslations("writer.image");
  const errorMessage = useActionErrorMessage();
  const input = useRef<HTMLInputElement>(null);
  const [images, setImages] = useState<LibraryImage[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [alt, setAlt] = useState("");
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    let active = true;
    fetch("/api/me/media", { headers: { accept: "application/json" } })
      .then((response) => response.json())
      .then((data: unknown) => active && setImages(readImages(data)))
      .catch(() => active && setImages([]));
    return () => {
      active = false;
    };
  }, [open]);

  const upload = (file: File) =>
    startTransition(async () => {
      const result = await uploadUserImage(file, "CONTENT");
      if (!result.ok) {
        toast.error(errorMessage(result.error));
        return;
      }
      setImages((current) => [
        { id: result.file.id, path: result.file.path, name: file.name },
        ...(current ?? []).filter((image) => image.id !== result.file.id),
      ]);
      setSelected(result.file.path);
    });

  const close = (next: boolean) => {
    if (!next) {
      setSelected(null);
      setAlt("");
    }
    onOpenChange(next);
  };

  const ready = selected !== null && (!requireAlt || alt.trim().length > 0);

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <input
              ref={input}
              type="file"
              accept={USER_IMAGE_TYPES.join(",")}
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              data-testid="image-picker-input"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) upload(file);
              }}
            />
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => input.current?.click()}
            >
              <Upload aria-hidden className="mr-2 h-4 w-4" />
              {pending ? t("uploading") : t("upload")}
            </Button>
          </div>
          <fieldset>
            <legend className="mb-2 text-sm font-medium">{t("library")}</legend>
            {images && images.length === 0 && (
              <p className="text-sm text-muted-foreground">{t("empty")}</p>
            )}
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {(images ?? []).map((image) => {
                const chosen = selected === image.path;
                return (
                  <button
                    key={image.id}
                    type="button"
                    aria-pressed={chosen}
                    aria-label={t("choose", { name: image.name })}
                    onClick={() => setSelected(image.path)}
                    className={cn(
                      "relative aspect-square overflow-hidden rounded-md border focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                      chosen ? "border-primary ring-2 ring-primary" : "border-border/60",
                    )}
                  >
                    <Image
                      src={mediaUrl(image.path) ?? ""}
                      alt=""
                      fill
                      sizes="160px"
                      className="object-cover"
                    />
                    {chosen && (
                      <Check
                        aria-hidden
                        className="absolute top-1 right-1 h-5 w-5 rounded-full bg-primary p-1 text-primary-foreground"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </fieldset>
          {requireAlt && (
            <div className="space-y-2">
              <Label htmlFor="image-alt">{t("alt")}</Label>
              <Input
                id="image-alt"
                value={alt}
                maxLength={300}
                onChange={(event) => setAlt(event.target.value)}
                aria-describedby="image-alt-hint"
              />
              <p id="image-alt-hint" className="text-xs text-muted-foreground">
                {t("altHint")}
              </p>
            </div>
          )}
          <div className="flex justify-end">
            <Button
              type="button"
              disabled={!ready}
              onClick={() => {
                if (!selected) return;
                onPick({ path: selected, alt: alt.trim() });
                close(false);
              }}
            >
              {t("insert")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
