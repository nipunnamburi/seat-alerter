import { readBookingDocument } from './capture';

/** Exports only public show headings and seat attributes. No cookies or tokens. */
export function buildSeatWatchBookmarklet(_params: { appUrl: string; ingestToken: string; email: string; watchId?: string }): string {
  const code = `(()=>{try{const host=location.hostname;if(!['www.district.in','district.in','in.bookmyshow.com','www.bookmyshow.com'].includes(host))throw new Error('Open a District or BookMyShow seat layout first.');const data=(${readBookingDocument.toString()})();if(!data.seats.length)throw new Error('No supported seats found. Open the seating plan first.');const blob=new Blob([JSON.stringify(data)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='seat-watch-capture.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){alert('seat-watch: '+e.message)}})();`;
  return `javascript:${encodeURIComponent(code)}`;
}
