"use client";
// Tiny synthesized soundscape: a bell at the off, galloping hooves, a crowd that swells
// down the home stretch and a cheer at the finish. Off until the player turns it on.
import { useEffect, useRef } from "react";

type Live = { t: number; over: boolean; progress: number } | null;

export function useRaceSound(enabled: boolean, live: Live) {
  const ctx = useRef<AudioContext | null>(null);
  const crowd = useRef<{ gain: GainNode } | null>(null);
  const lastHoof = useRef(0);
  const rang = useRef(false);
  const cheered = useRef(false);

  useEffect(() => {
    if (!enabled) {
      crowd.current?.gain.gain.setTargetAtTime(0, ctx.current!.currentTime, 0.2);
      return;
    }
    if (!ctx.current) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx.current = new AC();
      // Crowd: looping filtered noise.
      const c = ctx.current;
      const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
      const data = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < data.length; i++) {
        last = last * 0.97 + (Math.random() * 2 - 1) * 0.03;
        data[i] = last * 6;
      }
      const src = c.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const bp = c.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 700;
      bp.Q.value = 0.6;
      const gain = c.createGain();
      gain.gain.value = 0;
      src.connect(bp).connect(gain).connect(c.destination);
      src.start();
      crowd.current = { gain };
    }
    ctx.current.resume();
  }, [enabled]);

  useEffect(() => {
    const c = ctx.current;
    if (!enabled || !c) return;
    if (!live) {
      rang.current = false;
      cheered.current = false;
      crowd.current?.gain.gain.setTargetAtTime(0.02, c.currentTime, 0.5);
      return;
    }
    if (!rang.current && live.t >= 0 && live.t < 4) {
      rang.current = true;
      bell(c);
    }
    const level = live.over ? 0.05 : 0.04 + Math.max(0, live.progress - 0.6) * 0.5;
    crowd.current?.gain.gain.setTargetAtTime(level, c.currentTime, 0.3);
    if (!live.over && live.t > 0 && performance.now() - lastHoof.current > 115) {
      lastHoof.current = performance.now();
      hoof(c);
    }
    if (live.over && !cheered.current) {
      cheered.current = true;
      crowd.current?.gain.gain.setValueAtTime(0.35, c.currentTime);
      crowd.current?.gain.gain.setTargetAtTime(0.05, c.currentTime + 0.4, 1.2);
    }
  });
}

function hoof(c: AudioContext) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = "triangle";
  o.frequency.setValueAtTime(140 + Math.random() * 60, c.currentTime);
  o.frequency.exponentialRampToValueAtTime(60, c.currentTime + 0.06);
  g.gain.setValueAtTime(0.09, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.07);
  o.connect(g).connect(c.destination);
  o.start();
  o.stop(c.currentTime + 0.08);
}

function bell(c: AudioContext) {
  for (const f of [880, 1320]) {
    const o = c.createOscillator();
    const g = c.createGain();
    o.frequency.value = f;
    g.gain.setValueAtTime(0.12, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 1.4);
    o.connect(g).connect(c.destination);
    o.start();
    o.stop(c.currentTime + 1.5);
  }
}
