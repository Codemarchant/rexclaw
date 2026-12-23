/** The moves a rigged 2D look brings (server/iki_looks.py) sit in the avatar
 *  payload's custom_gestures, with the ids of the outfits that can play them. */

/** Whether a custom gesture can play in the outfit worn (0 = the main one). */
export function playsInOutfit(gesture, outfitId) {
    return !gesture.rig_outfits || gesture.rig_outfits.includes(Number(outfitId || 0));
}

/** For the companion, on a change of outfit: which of these moves go with the
 *  one they now have on, or "" for a wardrobe without any. */
export function outfitMovesNote(avatar, outfitId) {
    const moves = (avatar?.custom_gestures || []).filter((g) => g.rig_outfits);
    if (!moves.length) return "";
    const names = (list) => list.map((g) => `'${g.gesture_enum}'`).join(", ");
    const can = moves.filter((g) => playsInOutfit(g, outfitId));
    return can.length ? `Its own play_gesture moves work now: ${names(can)}.`
        : `These play_gesture moves don't exist in it: ${names(moves)}.`;
}
