"""Contrôle final : format, durée, volume. usage : python mesure.py video.mp4"""
import json,re,subprocess,sys
f=sys.argv[1]; i=json.loads(subprocess.run(['ffprobe','-v','error','-show_entries','format=duration:stream=codec_type,width,height,r_frame_rate','-of','json',f],check=True,capture_output=True,text=True).stdout)
v=next(s for s in i['streams'] if s['codec_type']=='video'); e=subprocess.run(['ffmpeg','-hide_banner','-nostats','-i',f,'-af','ebur128=framelog=quiet','-f','null','-'],capture_output=True,text=True).stderr
l=float(re.findall(r'I:\s+(-?[\d.]+) LUFS',e)[-1]); print(f"{v['width']}x{v['height']} {v['r_frame_rate']} {float(i['format']['duration']):.2f} s {l} LUFS")
if (v['width'],v['height'],v['r_frame_rate'])!=(1080,1920,'30/1') or abs(l+14)>1 or not any(s['codec_type']=='audio' for s in i['streams']): print('::error::format, son ou volume inattendu'); sys.exit(1)
