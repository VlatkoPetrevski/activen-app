import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useNavigate } from "react-router";
import { useApi } from "../../api/ApiContext.js";
import { useAuth, useMe } from "../../auth/AuthContext.js";
import { useI18n } from "../../i18n/I18nContext.js";
import { CENTER, cropRect, loadPicture, renderAvatar, type Crop } from "../../lib/avatar.js";
import { Avatar, useOwnPhoto } from "../../ui/Avatar.js";
import { Dialog } from "../../ui/Dialog.js";
import { Icon } from "../../ui/Icon.js";

const PREVIEW = 220;

/**
 * Choosing the square for the photo: drag the picture, zoom with the slider (or the arrow keys
 * on the picture). What is inside the circle is what others will see.
 */
function PhotoEditor({
  picture,
  onCancel,
  onSave,
}: {
  picture: ImageBitmap;
  onCancel(): void;
  onSave(crop: Crop): Promise<void>;
}) {
  const { t } = useI18n();
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number; crop: Crop } | null>(null);
  const [crop, setCrop] = useState<Crop>(CENTER);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const { sx, sy, side } = cropRect(picture.width, picture.height, crop);
    ctx.clearRect(0, 0, PREVIEW, PREVIEW);
    ctx.drawImage(picture, sx, sy, side, side, 0, 0, PREVIEW, PREVIEW);
  }, [picture, crop]);

  const clamp = (v: number) => Math.max(-1, Math.min(1, v));
  const move = (dx: number, dy: number, from: Crop) => {
    // Dragging the picture right shows more of its left side: the crop moves the other way.
    const { side } = cropRect(picture.width, picture.height, from);
    const roomX = (picture.width - side) / 2 || 1;
    const roomY = (picture.height - side) / 2 || 1;
    const scale = side / PREVIEW;
    setCrop({
      ...from,
      x: clamp(from.x - (dx * scale) / roomX),
      y: clamp(from.y - (dy * scale) / roomY),
    });
  };
  const down = (e: ReactPointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, crop };
  };
  const moved = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (d) move(e.clientX - d.x, e.clientY - d.y, d.crop);
  };

  return (
    <div className="stack-l" style={{ alignItems: "center" }}>
      <canvas
        ref={canvas}
        width={PREVIEW}
        height={PREVIEW}
        className="photo-crop"
        tabIndex={0}
        role="img"
        aria-label={t("photo.preview")}
        onPointerDown={down}
        onPointerMove={moved}
        onPointerUp={() => (drag.current = null)}
        onKeyDown={(e) => {
          const step = 12;
          const keys: Record<string, [number, number]> = {
            ArrowLeft: [step, 0],
            ArrowRight: [-step, 0],
            ArrowUp: [0, step],
            ArrowDown: [0, -step],
          };
          const d = keys[e.key];
          if (d) {
            e.preventDefault();
            move(d[0], d[1], crop);
          }
        }}
      />
      <label className="field" style={{ width: "100%", maxWidth: 280 }}>
        <span className="label">{t("photo.zoom")}</span>
        <input
          type="range"
          min={1}
          max={4}
          step={0.05}
          value={crop.zoom}
          onChange={(e) => setCrop({ ...crop, zoom: Number(e.target.value) })}
        />
      </label>
      <p className="tiny muted" style={{ textAlign: "center" }}>
        {t("photo.privacy")}
      </p>
      <div className="row wrap" style={{ justifyContent: "center" }}>
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>
          {t("common.cancel")}
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void onSave(crop).finally(() => setBusy(false));
          }}
        >
          {busy ? t("photo.saving") : t("photo.save")}
        </button>
      </div>
    </div>
  );
}

/** Top of the profile: photo (change or remove), name, email, roles and sign-out. */
export function ProfileHeader() {
  const api = useApi();
  const me = useMe();
  const { signOut } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const photo = useOwnPhoto();
  const input = useRef<HTMLInputElement>(null);
  const [picture, setPicture] = useState<ImageBitmap | null>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const done = async (text: string) => {
    await queryClient.invalidateQueries({ queryKey: ["me", "profile"] });
    setMessage({ kind: "ok", text });
  };
  const choose = async (file: File | undefined) => {
    setMessage(null);
    if (!file) return;
    try {
      setPicture(await loadPicture(file));
    } catch {
      setMessage({ kind: "error", text: t("photo.unreadable") });
    }
  };
  const save = async (crop: Crop) => {
    if (!picture) return;
    try {
      await api.uploadAvatar(await renderAvatar(picture, crop));
      setPicture(null);
      await done(t("photo.saved"));
    } catch {
      setMessage({ kind: "error", text: t("photo.error") });
    }
  };
  const remove = async () => {
    try {
      await api.removeAvatar();
      await done(t("photo.removed"));
    } catch {
      setMessage({ kind: "error", text: t("common.error") });
    }
  };

  return (
    <section className="card profile-head" aria-label={t("nav.profile")}>
      <div className="profile-photo">
        <Avatar name={me.user.displayName} src={photo} size={88} />
        <button
          type="button"
          className="photo-badge"
          aria-label={photo ? t("photo.change") : t("photo.add")}
          onClick={() => input.current?.click()}
        >
          <Icon name="camera" size={16} />
        </button>
        <input
          ref={input}
          type="file"
          accept="image/*"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            void choose(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      <div className="grow stack" style={{ gap: 4, minWidth: 0 }}>
        <h1 className="sr-only">{t("nav.profile")}</h1>
        <h2 className="profile-name">{me.user.displayName}</h2>
        {me.user.email && <span className="small muted ellipsis">{me.user.email}</span>}
        <div className="chips">
          {me.user.roles
            .filter((r) => r !== "admin")
            .map((r) => (
              <span key={r} className="chip">
                {t(`role.${r}`)}
              </span>
            ))}
        </div>
        {photo && (
          <button type="button" className="link-btn tiny" onClick={() => void remove()}>
            {t("photo.remove")}
          </button>
        )}
      </div>
      <button
        type="button"
        className="btn btn-secondary btn-small profile-signout"
        onClick={() => void signOut().then(() => navigate("/sign-in", { replace: true }))}
      >
        <Icon name="logout" size={16} /> {t("auth.signOut")}
      </button>
      {message && (
        <div
          className={`alert ${message.kind === "ok" ? "success" : "error"} full`}
          role={message.kind === "ok" ? "status" : "alert"}
        >
          {message.text}
        </div>
      )}
      <Dialog open={picture !== null} title={t("photo.title")} onClose={() => setPicture(null)}>
        {picture && (
          <PhotoEditor picture={picture} onCancel={() => setPicture(null)} onSave={save} />
        )}
      </Dialog>
    </section>
  );
}
