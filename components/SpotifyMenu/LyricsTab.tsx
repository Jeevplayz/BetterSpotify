/*
 * Vencord, a modification for Discord's desktop app
 * GPL v3
 */

import { classNameFactory } from "@api/Styles";
import { classes } from "@utils/misc";
import { React, TextInput, useEffect, useState, useStateFromStores } from "@webpack/common";

import { fetchLyrics, LookupTrack, LyricsLine, LyricsResult } from "../../lib/lyrics";
import { SpotifyStore } from "../../SpotifyStore";
import { LyricsLineText } from "../LyricsLineText";
import { useAsyncResource } from "./hooks";
import { LoadingMessage, StatusMessage } from "./rows";

const cl = classNameFactory("vc-spotify-");

const EMPTY_LYRICS: LyricsResult = { synced: null, plain: null, instrumental: false };

/** Polls the store's extrapolated playback position while synced lyrics are shown, to drive line highlighting. */
function useLivePosition(enabled: boolean, isPlaying: boolean, hasWordSync: boolean): number {
    const [position, setPosition] = useState(SpotifyStore.position ?? 0);

    useEffect(() => {
        setPosition(SpotifyStore.position ?? 0);
        if (!enabled || !isPlaying) return;

        const id = setInterval(() => setPosition(SpotifyStore.position ?? 0), hasWordSync ? 250 : 500);
        return () => clearInterval(id);
    }, [enabled, isPlaying, hasWordSync]);

    return position;
}

/** Index of the last line whose timestamp has passed, i.e. the line that should be highlighted right now. */
function findActiveIndex(lines: LyricsLine[] | null, position: number): number {
    if (!lines?.length) return -1;

    let index = -1;
    for (let i = 0; i < lines.length; i++) {
        if (lines[i].time > position) break;
        index = i;
    }
    return index;
}

export function LyricsTab() {
    const track = useStateFromStores([SpotifyStore], () => SpotifyStore.track);
    const isPlaying = useStateFromStores([SpotifyStore], () => SpotifyStore.isPlaying);
    const [songName, setSongName] = useState("");
    const [artistName, setArtistName] = useState("");
    const [manualTrack, setManualTrack] = useState<LookupTrack | null>(null);
    const activeTrack: LookupTrack | null = manualTrack ?? track;
    const activeArtistNames = activeTrack?.artists.map(artist => artist.name).join(", ") ?? "";

    const lyrics = useAsyncResource<LyricsResult>(
        () => (activeTrack ? fetchLyrics(activeTrack) : Promise.resolve(EMPTY_LYRICS)),
        EMPTY_LYRICS,
        [activeTrack?.name, activeArtistNames, activeTrack?.album?.name, activeTrack?.duration],
        "Failed to load lyrics:",
        Boolean(activeTrack)
    );

    const hasSynced = Boolean(lyrics.data.synced?.length);
    const hasWordSync = Boolean(lyrics.data.synced?.some(line => line.words?.length));
    const livePosition = useLivePosition(hasSynced && !manualTrack, isPlaying && !manualTrack, hasWordSync);
    const position = manualTrack ? 0 : livePosition;
    const activeIndex = findActiveIndex(lyrics.data.synced, position);

    const activeLineRef = React.useRef<HTMLDivElement | null>(null);

    // Keep the current line centered as playback advances.
    useEffect(() => {
        activeLineRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, [activeIndex]);

    const submitSearch = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const name = songName.trim();
        if (!name) return;
        const artist = artistName.trim();
        setManualTrack({ name, duration: 0, artists: artist ? [{ name: artist }] : [] });
    };

    return (
        <div className={cl("lyrics-tab")}>
            <form className={cl("lyrics-search")} onSubmit={submitSearch}>
                <TextInput value={songName} placeholder="Song title" onChange={value => setSongName(value)} />
                <TextInput value={artistName} placeholder="Artist (optional)" onChange={value => setArtistName(value)} />
                <button type="submit" className="vc-spotify-search-submit" disabled={!songName.trim()}>Find Lyrics</button>
                {manualTrack && <button
                    type="button"
                    className={classes("vc-spotify-search-submit", cl("lyrics-now-playing"))}
                    onClick={() => {
                        setManualTrack(null);
                        setSongName("");
                        setArtistName("");
                    }}
                    disabled={!track}
                    title={track ? "Return to the currently playing track's lyrics" : "No currently playing Spotify track is available"}
                >Return to Now Playing</button>}
            </form>

            {activeTrack && <div className={cl("lyrics-track")}>
                <div className={cl("lyrics-track-name")} title={activeTrack.name}>{activeTrack.name}</div>
                {activeArtistNames && <div className={cl("lyrics-track-artist")}>{activeArtistNames}</div>}
            </div>}

            {!activeTrack && !lyrics.loading && !lyrics.error && (
                <StatusMessage>Search by song title to find lyrics. Spotify connection and Premium are not required.</StatusMessage>
            )}

            {activeTrack && <>
            <div className={cl("lyrics-body")}>
                {lyrics.loading && <LoadingMessage label="Loading lyrics..." />}

                {!lyrics.loading && lyrics.error && (
                    <div className="vc-spotify-search-error">{lyrics.error}</div>
                )}

                {!lyrics.loading && !lyrics.error && lyrics.data.instrumental && (
                    <StatusMessage>This track is instrumental — no lyrics to show.</StatusMessage>
                )}

                {!lyrics.loading && !lyrics.error && !lyrics.data.instrumental
                    && !lyrics.data.synced && !lyrics.data.plain && (
                    <StatusMessage>No lyrics found for this track.</StatusMessage>
                )}

                {!lyrics.loading && lyrics.data.synced && (
                    <div className={cl("lyrics-synced")}>
                        {lyrics.data.synced.map((line, i) => (
                            <div
                                key={i}
                                ref={i === activeIndex ? activeLineRef : undefined}
                                className={classes(cl("lyrics-line"), i === activeIndex && "is-active", Boolean(line.words?.length) && "is-word-synced")}
                            >
                                <LyricsLineText line={line} position={position} highlightWord={i === activeIndex} />
                            </div>
                        ))}
                    </div>
                )}

                {!lyrics.loading && !lyrics.data.synced && lyrics.data.plain && (
                    <div className={cl("lyrics-plain")}>
                        {lyrics.data.plain.split("\n").map((line, i) => (
                            <div key={i} className={cl("lyrics-plain-line")}>{line || "\u00A0"}</div>
                        ))}
                    </div>
                )}
            </div>

            {hasSynced && !isPlaying && !manualTrack && (
                <div className={cl("lyrics-paused-hint")}>Playback is paused — lyrics won't advance.</div>
            )}
            </>}
        </div>
    );
}
