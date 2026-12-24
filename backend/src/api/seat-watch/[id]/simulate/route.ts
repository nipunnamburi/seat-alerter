import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/backend/lib/prisma';
import { buildSimulationSnapshots, computeSeatDiff } from '@/shared/seat-watch/diff';
import { serializeSeatWatch } from '@/backend/lib/seat-watch/serialize';
export const runtime='nodejs';
export async function POST(req:NextRequest,context:{params:Promise<{id:string}>}){
  try {
    const {id}=await context.params;
    const body=await req.json();
    const watch=await prisma.seatWatch.findUnique({where:{id}});
    if(!watch)return NextResponse.json({error:'Watch not found.'},{status:404});
    if(typeof body.email!=='string'||body.email.trim().toLowerCase()!==watch.email.toLowerCase())return NextResponse.json({error:'Matching email is required.'},{status:403});
    const filters={targetRows:watch.targetRows,seatRange:watch.seatRange,minConsecutive:watch.minConsecutive,watchHolds:watch.watchHolds,targetSeats:watch.targetSeats};
    const {baselineStates,baselineHistory,transitionedStates}=buildSimulationSnapshots(filters);
    if(watch.targetSeats.length)for(const seat of watch.targetSeats){baselineStates[seat]='blocked';transitionedStates[seat]='available';}
    const diff=computeSeatDiff({previousStates:baselineStates,previousHistory:baselineHistory,currentStates:transitionedStates,filters});
    // Pure preview: no live snapshots, watch state, cooldown logs, or outbound email.
    return NextResponse.json({simulated:true,watch:serializeSeatWatch(watch),triggerReason:diff.triggerReason,matchedSeats:diff.allMatchedSeats,clusters:diff.clusters,seatLayoutUrl:watch.sourceUrl,emailResult:{sent:false,provider:'preview_only',note:'Simulation only. No email sent; live monitoring history unchanged.'}});
  }catch{return NextResponse.json({error:'Could not simulate this watch.'},{status:400});}
}
