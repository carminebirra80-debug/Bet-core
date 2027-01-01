-- Run with the project admin role. Synthetic input, no writes. All checks must be true.
with sample as (
 select '{"minute":50,"home":0,"away":0,"status":"STATUS_SECOND_HALF","homeStats":{"totalShots":2,"shotsOnTarget":1,"redCards":0},"awayStats":{"totalShots":4,"shotsOnTarget":2,"redCards":0}}'::jsonb x
), pair as (
 select x,x||'{"minute":60,"homeStats":{"totalShots":5,"shotsOnTarget":3,"redCards":0}}'::jsonb y from sample
)
select garmin_radar.pressure(x,y)->>'side'='home' as signal,
 garmin_radar.pressure(x,y||'{"home":1}') is null as score_changed,
 garmin_radar.pressure(x,y-'awayStats') is null as missing,
 garmin_radar.pressure(x,y||'{"minute":72}') is null as elapsed,
 garmin_radar.pressure(x,jsonb_set(y,'{awayStats,redCards}','1')) is null as red,
 garmin_radar.pressure(x,jsonb_set(y,'{homeStats,shotsOnTarget}','2')) is null as low_target,
 garmin_radar.pressure(x,jsonb_set(y,'{homeStats,totalShots}','4')) is null as low_shots,
 garmin_radar.pressure(x,y||'{"status":"HT"}') is null as halftime
from pair;
