import { useQuery } from "@tanstack/react-query";
import { useApi } from "../api/ApiContext.js";
import { initials } from "../lib/dates.js";

const COLORS = ["#1E5A5E", "#B5482B", "#7A4FB0", "#276B43", "#8F5E12", "#4A6FA5"];

/** A person's photo, or their initials on a color picked from the name. */
export function Avatar({
  name,
  large,
  src,
  size,
}: {
  name: string;
  large?: boolean;
  src?: string | null | undefined;
  /** Pixel size (overrides `large`). */
  size?: number;
}) {
  const hash = [...name].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
  const style = size ? { width: size, height: size, fontSize: Math.round(size * 0.38) } : {};
  if (src)
    return (
      <img className={`avatar${large ? " l" : ""}`} src={src} alt="" style={style} aria-hidden />
    );
  return (
    <span
      className={`avatar${large ? " l" : ""}`}
      style={{ background: COLORS[hash % COLORS.length], ...style }}
      aria-hidden
    >
      {initials(name)}
    </span>
  );
}

/** The signed-in person's photo URL (null while loading or without a photo). */
export function useOwnPhoto(): string | null {
  const api = useApi();
  const profile = useQuery({ queryKey: ["me", "profile"], queryFn: () => api.profile() });
  const version = profile.data?.avatar ?? null;
  const photo = useQuery({
    queryKey: ["me", "avatar", version],
    queryFn: () => api.avatarUrl(version ?? ""),
    enabled: version !== null,
    staleTime: Number.POSITIVE_INFINITY,
  });
  return version ? (photo.data ?? null) : null;
}
