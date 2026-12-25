"use client";

import { useEffect, useRef } from "react";

const INTERACTIVE_SELECTOR =
  'a, button, summary, label, select, input, textarea, [role="button"], [tabindex]:not([tabindex="-1"])';

export function InvertCursor() {
  const cursorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = cursorRef.current;
    if (!el) return;

    const finePointerMq = window.matchMedia("(hover: hover) and (pointer: fine)");
    if (!finePointerMq.matches) return;

    const reducedMotionMq = window.matchMedia("(prefers-reduced-motion: reduce)");

    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;
    let isVisible = false;
    let isInteractive = false;
    let isPressed = false;
    let rafId = 0;

    const updateStateClasses = () => {
      el.classList.toggle("is-visible", isVisible);
      el.classList.toggle("is-interactive", isInteractive);
      el.classList.toggle("is-pressed", isPressed);
    };

    const setCursorEnabled = (enabled: boolean) => {
      document.documentElement.classList.toggle("has-invert-cursor", enabled);
    };

    const renderFrame = () => {
      const ease = reducedMotionMq.matches ? 1 : 0.24;
      currentX += (targetX - currentX) * ease;
      currentY += (targetY - currentY) * ease;
      el.style.transform = `translate3d(${currentX}px, ${currentY}px, 0) translate(-50%, -50%)`;

      if (
        isVisible &&
        (Math.abs(targetX - currentX) > 0.1 || Math.abs(targetY - currentY) > 0.1)
      ) {
        rafId = window.requestAnimationFrame(renderFrame);
      } else {
        rafId = 0;
      }
    };

    const scheduleFrame = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") {
        isVisible = false;
        setCursorEnabled(false);
        updateStateClasses();
        return;
      }

      targetX = event.clientX;
      targetY = event.clientY;

      if (!isVisible) {
        currentX = targetX;
        currentY = targetY;
        isVisible = true;
        setCursorEnabled(true);
      }

      const target = event.target as Element | null;
      isInteractive = Boolean(target?.closest(INTERACTIVE_SELECTOR));
      updateStateClasses();
      scheduleFrame();
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" && event.pointerType !== "pen") return;
      isPressed = true;
      updateStateClasses();
    };

    const onPointerUp = () => {
      isPressed = false;
      updateStateClasses();
    };

    const onMouseOut = (event: MouseEvent) => {
      if (!event.relatedTarget) {
        isVisible = false;
        isPressed = false;
        updateStateClasses();
      }
    };

    const onWindowBlur = () => {
      isVisible = false;
      isPressed = false;
      updateStateClasses();
    };

    const onMqChange = (event: MediaQueryListEvent) => {
      if (!event.matches) {
        isVisible = false;
        isPressed = false;
        setCursorEnabled(false);
        updateStateClasses();
      }
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("pointerup", onPointerUp, { passive: true });
    document.addEventListener("mouseout", onMouseOut);
    window.addEventListener("blur", onWindowBlur);
    finePointerMq.addEventListener("change", onMqChange);

    return () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
      setCursorEnabled(false);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      document.removeEventListener("mouseout", onMouseOut);
      window.removeEventListener("blur", onWindowBlur);
      finePointerMq.removeEventListener("change", onMqChange);
    };
  }, []);

  return (
    <div
      ref={cursorRef}
      aria-hidden="true"
      className="invert-cursor"
    />
  );
}
