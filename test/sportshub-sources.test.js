import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveStreams} from '../src/worker.js';

test('all five SportsHub sources can return a stream on the same cold match lookup',async()=>{
  const providers=[
    ['https://cncverse.dpdns.org/config','tv','cnc_SportzXLiveEvents_tv'],
    ['https://pengu.uk/config','tv','pp-live-football'],
    ['https://sports.nebulapro.xyz/config','sports','streamed-events-live-now'],
    ['https://nuviosports.xyz','tv','nuvio_sports_football'],
    ['https://stremverse1.alwaysdata.net','tv','stremverse_live_events']
  ];
  const fixture={team1:{teamName:'Bayern'},team2:{teamName:'Bremen'}};
  let upstreamCalls=0;
  const streams=await resolveStreams(fixture,providers.slice(0,3).map(([base])=>base+'/manifest.json'),async url=>{
    for(const [base,type,id] of providers){
      if(!url.startsWith(base+'/'))continue;
      upstreamCalls++;
      const path=url.slice(base.length);
      if(path==='/manifest.json')return Response.json({name:id,catalogs:[
        {id,type,name:id,extra:[{name:'search'}]}, {id:'upcoming',type,name:'Upcoming'}
      ]});
      if(path==='/catalog/'+type+'/'+id+'.json')return Response.json({metas:[
        {id:'home:away',name:'Bayern vs Bremen'}, {id:'wrong',name:'Bayern vs Dortmund'}
      ]});
      if(path==='/stream/'+type+'/home%3Aaway.json')return Response.json({streams:[{url:base+'/live.m3u8'}]});
      assert.fail('Unexpected provider path '+path);
    }
    return new Response(null,{status:404});
  });
  assert.deepEqual(streams.map(s=>s.url).sort(),providers.map(([base])=>base+'/live.m3u8').sort());
  assert.equal(upstreamCalls,15);
});
