#!/usr/bin/env python3
"""Create original Punjabi voiceover + royalty-free synthesized instrumental for the Reel."""
import math, os, random, struct, subprocess, wave
ROOT=os.path.dirname(os.path.abspath(__file__))
OUT=os.path.join(ROOT,"..","renders")
os.makedirs(OUT,exist_ok=True)
RATE=44100
DURATION=15.0
VOICE=os.path.join(OUT,"hakkabakka-punjabi-voice.wav")
MUSIC=os.path.join(OUT,"hakkabakka-original-music.wav")
MIX=os.path.join(OUT,"hakkabakka-reel-audio.mp3")
SCRIPT="ਹੱਕਾ ਬੱਕਾ ਕੈਫੇ, ਜਲੰਧਰ! ਅੰਮ੍ਰਿਤਸਰੀ ਕੁਲਚੇ ਦਾ ਅਸਲੀ ਦੇਸੀ ਸਵਾਦ। ਕਰਾਰੇ ਕੁਲਚੇ, ਮਜ਼ੇਦਾਰ ਮਸਾਲਾ ਤੇ ਪੰਜਾਬੀ ਸਵਾਦ ਦਾ ਪੂਰਾ ਤੜਕਾ। ਅੱਜ ਹੀ ਆਰਡਰ ਕਰੋ, ਹੱਕਾ ਬੱਕਾ ਡਾਟ ਇਨ!"
subprocess.run(["espeak-ng","-v","pa","-s","142","-p","43","-a","180","-w",VOICE,SCRIPT],check=True)
# Original upbeat instrumental: warm plucked pentatonic motif, bass pulse and soft dhol-like low hits.
# No third-party recording or copyrighted song is used.
random.seed(19)
notes=[293.66,349.23,392.00,440.00,523.25,440.00,392.00,349.23]
chords=[146.83,174.61,196.00,174.61]
samples=[]
for i in range(int(RATE*DURATION)):
    t=i/RATE
    beat=t%0.5
    # Soft bass pulse on each beat
    bass_f=chords[int(t//2)%len(chords)]
    bass_env=math.exp(-beat*5.0)
    bass=0.20*bass_env*math.sin(2*math.pi*bass_f*t)
    # Bright short pluck every half second
    slot=int(t/0.5)
    local=t-slot*0.5
    f=notes[slot%len(notes)]
    env=math.exp(-local*5.5)
    pluck=0.14*env*(math.sin(2*math.pi*f*t)+0.28*math.sin(2*math.pi*f*2.01*t))
    # Gentle dhol-like low thump at beat start
    kick_env=math.exp(-local*22)
    kick=0.16*kick_env*math.sin(2*math.pi*(85-25*min(local/0.12,1))*t)
    # Quiet high shaker tick on off-beats
    half=t%0.25
    shaker=0.018*math.exp(-half*70)*random.uniform(-1,1)
    # Fade in/out to avoid clicks
    fade=min(1.0,t/0.35,(DURATION-t)/0.7)
    v=max(-0.85,min(0.85,(bass+pluck+kick+shaker)*max(0,fade)))
    samples.append(v)
with wave.open(MUSIC,"wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(RATE)
    raw=bytearray()
    for v in samples:
        q=int(v*32767); raw.extend(struct.pack("<hh",q,q))
    w.writeframes(raw)
# Mix the Punjabi narration clearly above the original instrumental bed.
subprocess.run([
 "ffmpeg","-y","-i",VOICE,"-i",MUSIC,
 "-filter_complex",
 "[0:a]adelay=450|450,apad=pad_dur=15,atrim=0:15,volume=1.25[voice];"
 "[1:a]volume=0.30[music];"
 "[voice][music]amix=inputs=2:duration=longest:dropout_transition=1,"
 "loudnorm=I=-16:TP=-1.5:LRA=11[a]",
 "-map","[a]","-t","15","-c:a","libmp3lame","-b:a","192k",MIX
],check=True)
print("Created:",MIX)
