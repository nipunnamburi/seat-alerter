import { NextRequest, NextResponse } from 'next/server';
import { z } from 'seat-watch-zod';
import { parseBookingObservation } from '@/shared/seat-watch/capture';
const schema=z.object({sourceUrl:z.string().max(4096).url(),capturedAt:z.string().datetime(),movieTitle:z.string().max(180).optional(),language:z.string().max(60).optional(),showDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),showTimeIst:z.string().max(30).optional(),venueName:z.string().max(180).optional(),screen:z.string().max(80).optional(),headings:z.array(z.string().max(500)).max(100),seats:z.array(z.object({aria:z.string().max(500),text:z.string().max(50),state:z.string().max(50),id:z.string().max(100)})).min(1).max(10000)});
export async function POST(req:NextRequest){
  try {
    const raw=await req.text(); if(raw.length>2000000)return NextResponse.json({error:'Capture is too large.'},{status:413});
    const observation=schema.parse(JSON.parse(raw));
    if(new Date(observation.capturedAt).getTime()>Date.now()+60000)throw new Error('Capture timestamp is in the future.');
    const result=parseBookingObservation(observation);result.layout.provenance='browser-import';
    return NextResponse.json(result);
  }catch(err){return NextResponse.json({error:err instanceof Error?err.message:'Invalid capture.'},{status:400});}
}
