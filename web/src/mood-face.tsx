import type {ReactNode} from 'react';
import type {Mood} from './api';

const faces = {
 SAD: {
  fill:'#aaa0b6',ink:'#382f49',
  features:<><path d="m14 19 4-2m16 2-4-2"/><circle cx="17" cy="22" r="1.7" fill="currentColor" stroke="none"/><circle cx="31" cy="22" r="1.7" fill="currentColor" stroke="none"/><path d="M16 32a8 7 0 0 1 16 0Z" fill="currentColor" stroke="none"/></>,
 },
 WORRIED: {
  fill:'#9a83b7',ink:'#2f2046',
  features:<><circle cx="16" cy="20" r="2" fill="currentColor" stroke="none"/><circle cx="32" cy="20" r="2" fill="currentColor" stroke="none"/><path d="M19 30c2-5 8-5 10 0"/></>,
 },
 CALM: {
  fill:'#c6addf',ink:'#49345e',
  features:<><circle cx="16" cy="21" r="1.8" fill="currentColor" stroke="none"/><circle cx="32" cy="21" r="1.8" fill="currentColor" stroke="none"/><path d="M21 27c2 2 4 2 6 0"/><path d="M12 26h2m20 0h2" opacity=".35"/></>,
 },
 JOY: {
  fill:'#e5d3fa',ink:'#513968',
  features:<><circle cx="16" cy="20" r="2.1" fill="currentColor" stroke="none"/><circle cx="32" cy="20" r="2.1" fill="currentColor" stroke="none"/><path d="M19 26c1.5 2.5 3 3.5 5 3.5s3.5-1 5-3.5"/></>,
 },
 EXCITED: {
  fill:'#f3df88',ink:'#322e19',
  features:<><path d="M13 20c2-3 5-3 7 0m8 0c2-3 5-3 7 0"/><path d="M14 25h20c0 6-4 10-10 10s-10-4-10-10Z" fill="currentColor" stroke="none"/></>,
 },
} satisfies Record<Mood,{fill:string;ink:string;features:ReactNode}>;

export function MoodFace({mood,className='',recorded=false}:{mood:Mood|null;className?:string;recorded?:boolean}){
 const face=mood?faces[mood]:null;
 return <svg className={`mood-face ${className}`} viewBox="0 0 48 48" width="48" height="48" aria-hidden="true" focusable="false" data-mood={mood??'empty'}>
  <circle cx="24" cy="24" r="23.5" fill={face?.fill??'#e4e2e8'}/>
  {face?<g color={face.ink} fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">{face.features}</g>:recorded?<circle cx="24" cy="24" r="2" fill="#8b8199"/>:null}
 </svg>;
}
