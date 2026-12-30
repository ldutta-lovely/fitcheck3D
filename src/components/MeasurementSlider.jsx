import { useRef } from 'react';

const GESTURE_THRESHOLD = 6;

export default function MeasurementSlider({ label, valueText, min, max, value, onChange }) {
  const inputRef = useRef(null);
  const gestureRef = useRef(null);

  function setValueFromPointer(event) {
    const track = event.currentTarget;
    const bounds = track.getBoundingClientRect();
    const thumbSize = parseFloat(getComputedStyle(track).getPropertyValue('--studio-slider-thumb-size'));
    const fraction = (event.clientX - bounds.left - thumbSize / 2) / (bounds.width - thumbSize);
    const nextValue = Math.round(min + Math.max(0, Math.min(1, fraction)) * (max - min));
    if (nextValue !== value) onChange(nextValue);
  }

  function startGesture(event) {
    // Native pointer handling applies whenever the input itself receives the event.
    if (event.target !== event.currentTarget || !event.isPrimary || event.button !== 0) return;
    if (getComputedStyle(inputRef.current).pointerEvents !== 'none') return;

    gestureRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY, axis: null };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveGesture(event) {
    const gesture = gestureRef.current;
    if (!gesture || gesture.id !== event.pointerId) return;

    const dx = Math.abs(event.clientX - gesture.x);
    const dy = Math.abs(event.clientY - gesture.y);
    if (!gesture.axis && Math.max(dx, dy) >= GESTURE_THRESHOLD) {
      gesture.axis = dx > dy ? 'horizontal' : 'vertical';
    }
    if (gesture.axis === 'horizontal') setValueFromPointer(event);
  }

  function endGesture(event) {
    const gesture = gestureRef.current;
    if (!gesture || gesture.id !== event.pointerId) return;
    gestureRef.current = null;
    if (gesture.axis === 'vertical') return;

    setValueFromPointer(event);
    inputRef.current.focus({ preventScroll: true });
  }

  function cancelGesture(event) {
    if (gestureRef.current?.id === event.pointerId) gestureRef.current = null;
  }

  return (
    <div
      className="studio-slider-hitbox"
      onPointerDown={startGesture}
      onPointerMove={moveGesture}
      onPointerUp={endGesture}
      onPointerCancel={cancelGesture}
      onLostPointerCapture={cancelGesture}
    >
      <input
        ref={inputRef}
        type="range"
        aria-label={label}
        aria-valuetext={valueText}
        min={min}
        max={max}
        step={1}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="studio-slider"
      />
    </div>
  );
}
