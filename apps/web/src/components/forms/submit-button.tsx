// Locks at once while the request runs and names the work ("Signing in…"). aria-busy keeps it
// focusable and announced; the hourglass is decorative.
export function SubmitButton({
  pending,
  idle,
  busy,
}: {
  pending: boolean;
  idle: string;
  busy: string;
}) {
  return (
    <button type="submit" className="tp-btn" disabled={pending} aria-busy={pending || undefined}>
      {pending ? (
        <svg className="tp-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 3h12M6 21h12M8 3v4l4 5 4-5V3M8 21v-4l4-5 4 5v4" />
        </svg>
      ) : null}
      {pending ? busy : idle}
    </button>
  );
}
