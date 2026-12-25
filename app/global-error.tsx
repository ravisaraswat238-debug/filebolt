"use client";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "1.5rem",
          backgroundColor: "#ffffff",
          color: "#111111",
          fontFamily: "system-ui, -apple-system, sans-serif",
        }}
      >
        <div
          style={{
            maxWidth: "28rem",
            width: "100%",
            textAlign: "center",
            borderRadius: "24px",
            padding: "2rem",
            backgroundColor: "#fff8f6",
            boxShadow: "0 18px 50px -15px rgba(15, 18, 34, 0.1)",
          }}
        >
          <p
            style={{
              margin: 0,
              fontSize: "0.7rem",
              fontWeight: 700,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              color: "#c23516",
            }}
          >
            FileBolt Error
          </p>
          <h1 style={{ marginTop: "0.5rem", fontSize: "1.5rem" }}>
            Unexpected application error
          </h1>
          <p style={{ fontSize: "0.9rem", color: "#525866", lineHeight: 1.5 }}>
            Please try again. If the issue persists, refresh the browser tab.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: "1.25rem",
              minHeight: "44px",
              padding: "0.65rem 1.4rem",
              borderRadius: "12px",
              border: 0,
              backgroundColor: "#ff5a34",
              color: "#111111",
              fontSize: "0.9rem",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Reload app
          </button>
        </div>
      </body>
    </html>
  );
}
