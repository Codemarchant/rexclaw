import React, { useState } from "react";
import { _t } from "../../lib/i18n";

/** What a finished piece had sealed inside: a picture or a video, a letter. */
export default function Prize({ piece }) {
    const [opened, setOpened] = useState(false);
    return (
        <>
            {piece.reward && (piece.reward.video ? (
                <video className="hw_done_reward" src={piece.reward.url} controls autoPlay loop playsInline />
            ) : (
                <a href={piece.reward.url} target="_blank" rel="noreferrer">
                    <img className="hw_done_reward" src={piece.reward.url} alt={piece.reward.name} />
                </a>
            ))}
            {piece.letter && (opened ? (
                <div className="hw_letter">{piece.letter}</div>
            ) : (
                <button className="hw_envelope is-ready" onClick={() => setOpened(true)}>
                    <i className="fa fa-envelope" /> {_t("Open the letter")}
                </button>
            ))}
        </>
    );
}
