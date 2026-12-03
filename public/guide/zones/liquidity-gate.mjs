// Observed prices are supplied by the trader. A sweep does not confirm a reversal.
const pos = value => Number.isFinite(value) && value > 0;
export function liquidityGate({enabled,side,target,extreme,invalidation}={}){
 if(!enabled)return {state:'off',pass:true};
 if(!['long','short'].includes(side))return {state:'direction',pass:false};
 if(!pos(target))return {state:'mark',pass:false};
 const bear=side==='short';
 const beyond=(price,pivot)=>bear?price>pivot:price<pivot;
 const touches=(price,pivot)=>bear?price>=pivot:price<=pivot;
 if(pos(invalidation)&&touches(target,invalidation))return {state:'outside',pass:false};
 if(!pos(extreme))return {state:'wait',pass:false};
 if(pos(invalidation)&&touches(extreme,invalidation))return {state:'invalidated',pass:false};
 if(!beyond(extreme,target))return {state:'wait',pass:false};
 return {state:'swept',pass:true};
}

export function markedLiquidity({side,anchor,invalidation,references=[]}={}){
 if(!['long','short'].includes(side))return [];
 const bear=side==='short';
 return references.filter(({price})=>pos(price)&&(!pos(anchor)||(bear?price>=anchor:price<=anchor))&&
  (!pos(invalidation)||(bear?price<invalidation:price>invalidation)))
  .sort((a,b)=>bear?a.price-b.price:b.price-a.price);
}
