export const CUP_MODES=Object.freeze(['race','duel','territory'])
export function createCup(previousMode){return {previousMode,index:0,roster:null,results:[]}}

export function settleCup(cup,ranking){
 if(!cup.roster||cup.results.length!==cup.index)return
 const count=cup.roster.length, groups=new Map()
 for(const {rank} of ranking)groups.set(rank,(groups.get(rank)??0)+1)
 // Keep scores in half-point units; a tied group splits all occupied places.
 cup.results.push(ranking.map(({id,rank})=>({id,rank,units:2*(count-rank)-(groups.get(rank)-1)})))
}
function standings(roster,results){
 const totals=new Map(roster.map(id=>[id,0]))
 for(const round of results)for(const row of round)totals.set(row.id,totals.get(row.id)+row.units)
 const last=new Map((results.at(-1)??[]).map(row=>[row.id,row]))
 const rows=[...totals].map(([id,units])=>({id,total:units/2,points:(last.get(id)?.units??0)/2,eventRank:last.get(id)?.rank??null})).sort((a,b)=>b.total-a.total)
 rows.forEach((row,i)=>{row.rank=i&&row.total===rows[i-1].total?rows[i-1].rank:i+1})
 return rows
}
export function cupState(cup){
 if(!cup)return null
 const {index,roster,results}=cup
 const rows=standings(roster??[],results), prior=new Map(results.length>1?standings(roster,results.slice(0,-1)).map(r=>[r.id,r.rank]):[])
 return {modes:CUP_MODES,index,locked:!!roster,roster:roster??[],complete:results.length===CUP_MODES.length,scored:results.length>index,
  standings:rows.map(row=>({...row,previousRank:prior.get(row.id)??null}))}
}
