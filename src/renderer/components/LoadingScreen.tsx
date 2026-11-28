import { Logo } from "./Logo";

export function LoadingScreen({
  error,
  retry,
}: {
  error: string;
  retry: () => void;
}) {
  return (
    <main
      className="loading-screen"
      aria-label="Opening dashP"
      aria-busy={!error}
    >
      <Logo className="loading-logo" />
      <h1>
        dash<span>P</span>
      </h1>
      <p className="loading-tagline">Your projects, in view.</p>
      {error ? (
        <div className="loading-error">
          <p role="alert">{error}</p>
          <button onClick={retry}>Try again</button>
        </div>
      ) : (
        <>
          <div className="loading-dots" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <p className="loading-status" role="status">
            Opening your workspace…
          </p>
        </>
      )}
      <small className="loading-footnote">
        Open source. All on your device.
      </small>
    </main>
  );
}
