import test from 'node:test'
import assert from 'node:assert/strict'
import {createCup,settleCup,cupState} from '../cup.mjs'

test('shared second place gets 5.5 each and a round cannot be credited twice',()=>{
 const cup=createCup('race');cup.roster='abcdefgh'.split('')
 const ranks=[1,2,2,4,5,6,7,8]
 const result=cup.roster.map((id,i)=>({id,rank:ranks[i]}))
 settleCup(cup,result);settleCup(cup,result)
 assert.deepEqual(cupState(cup).standings.map(r=>[r.rank,r.points,r.total]),[[1,7,7],[2,5.5,5.5],[2,5.5,5.5],[4,4,4],[5,3,3],[6,2,2],[7,1,1],[8,0,0]])
})

test('all three rounds weigh equally and cumulative ties remain shared',()=>{
 const cup=createCup('race');cup.roster=['a','b','c']
 for(const [i,order] of ['abc','bca','cab'].entries()){
  cup.index=i;settleCup(cup,[...order].map((id,j)=>({id,rank:j+1})))
 }
 const state=cupState(cup);assert.ok(state.complete)
 assert.deepEqual(state.standings.map(r=>[r.rank,r.total]),[[1,3],[1,3],[1,3]])
})
