// Copyright 2026 Codemarchant
/**
 * iki's player, drawing the same picture with less work.
 *
 * iki draws every part every frame, those at opacity 0 included (a rig has
 * dozens: the eyes of feelings not felt, hands not raised), and gives each
 * masked part a cleared stencil buffer and its own drawing of its masks.
 * Here what can't show is left out, neighbours behind the same masks share
 * one drawing of them, and each such group writes a number of its own, so
 * the stencil is cleared once a frame.
 */
import { IkiPlayer } from "@ikijs/engine";

// Below this, an 8-bit canvas stays as it was.
const SEEN = 1 / 512;
// iki's MASK_ALPHA_CUTOFF: a mask fainter than this covers nothing.
const MASKS = 0.5;
// The first of the stencil's numbers a group of masks writes; iki's own
// occlusion pass (super.drawOccluded) leaves 1s behind.
const FIRST = 2;
const LAST = 255;

export class RigPlayer extends IkiPlayer {
    drawParts(project, strip = false) {
        // A hit test: one pixel to a part, each with a stencil of its own.
        if (strip || !this.stencilAvailable) { super.drawParts(project, strip); return; }
        this._alphas = this.parts.map((p) => p.color[3] * this.evaluate(p).opacity);
        this._masks = null;      // those the stencil holds, as a key
        this._number = LAST;     // cleared before the first
        super.drawParts(project);
        this._alphas = null;
    }

    drawPart(index, ...rest) {
        if (this._alphas && this._alphas[index] < SEEN) return;
        super.drawPart(index, ...rest);
    }

    drawOccluded(...args) {
        this._masks = null;
        super.drawOccluded(...args);
    }

    drawClipped(index, maskIndices, ...rest) {
        if (!this._alphas) { super.drawClipped(index, maskIndices, ...rest); return; }
        if (this._alphas[index] < SEEN) return;
        const masks = maskIndices.filter((i) => this._alphas[i] >= MASKS);
        if (!masks.length) return;
        const { gl } = this;
        gl.enable(gl.STENCIL_TEST);
        const key = masks.join();
        if (key !== this._masks) {
            this._masks = key;
            if (this._number === LAST) {
                gl.clear(gl.STENCIL_BUFFER_BIT);
                this._number = FIRST - 1;
            }
            this._number += 1;
            gl.colorMask(false, false, false, false);
            gl.stencilFunc(gl.ALWAYS, this._number, 255);
            gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
            gl.uniform1f(this.uAlphaCutoff, MASKS);
            for (const i of masks) this.drawPart(i, ...rest);
            gl.uniform1f(this.uAlphaCutoff, 0);
            gl.colorMask(true, true, true, true);
            gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
        }
        gl.stencilFunc(gl.EQUAL, this._number, 255);
        this.drawPart(index, ...rest);
        gl.disable(gl.STENCIL_TEST);
    }
}
