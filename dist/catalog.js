export let products = [
 {id:'tee-essential',name:'T-shirt Essential',price:3500,category:'Unisexe',color:'Blanc craie',colors:['#efeee7','#242824','#8d9b79'],image:'tee.jpg',badge:'LE BASIQUE',sizes:['XS','S','M','L','XL'],description:'Une silhouette épurée à associer à un pantalon ample ou à glisser sous une surchemise. Le point de départ de ton vestiaire.'},
 {id:'hoodie-studio',name:'Hoodie Studio',price:7900,category:'Unisexe',color:'Gris chiné',colors:['#8c9691','#b5ad9b'],image:'hoodie.jpg',badge:'ESPRIT URBN',sizes:['XS','S','M','L','XL'],description:'Un volume décontracté et une allure sans effort. À porter seul ou en superposition pour composer ton propre équilibre.'},
 {id:'veste-city',name:'Veste City',price:11900,category:'Unisexe',color:'Kaki urbain',colors:['#675848','#282d28'],image:'jacket.jpg',badge:'LA PIÈCE FORTE',sizes:['S','M','L','XL'],description:'La pièce qui donne le ton. Une inspiration utilitaire à mélanger aux essentiels les plus simples du vestiaire.'},
 {id:'look-everyday',name:'Silhouette Everyday',price:8900,category:'Femme',color:'Bleu doux',colors:['#c4b3a0','#e7e3d7'],image:'look-woman.jpg',badge:'LE LOOK STUDIO',sizes:['XS','S','M','L'],description:'Une proposition de silhouette pour les journées qui ne se ressemblent pas. Photo d’inspiration ; ensemble et prix illustratifs.'},
 {id:'look-weekend',name:'Silhouette Week-end',price:9500,category:'Homme',color:'Tons urbains',colors:['#6d746b','#c4b3a0'],image:'look-man.jpg',badge:'L’ALLURE LIBRE',sizes:['S','M','L','XL'],description:'Un look décontracté imaginé pour sortir des habitudes. Photo d’inspiration ; ensemble et prix illustratifs.'},
 {id:'look-street',name:'Silhouette Street',price:9900,category:'Femme',color:'Mix de saison',colors:['#393833','#ae8f78'],image:'look-street.jpg',badge:'À TA FAÇON',sizes:['XS','S','M','L','XL'],description:'Des associations affirmées et une énergie de ville. Photo d’inspiration ; ensemble et prix illustratifs.'}
];
export function setStoreProducts(storeProducts) {
  products = storeProducts;
}
export const money = cents => new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR',maximumFractionDigits:2}).format(cents/100);
export function sanitizeCart(value){
 if(!Array.isArray(value))return [];
 const result=[];
 for(const line of value){
  if(!line||typeof line!=='object')continue;
  const product=products.find(p=>p.id===line.id);
  if(!product||!product.sizes.includes(line.size)||!Number.isInteger(line.quantity)||line.quantity<1)continue;
  const existing=result.find(x=>x.id===line.id&&x.size===line.size);
  if(existing)existing.quantity=Math.min(10,existing.quantity+line.quantity);
  else result.push({id:line.id,size:line.size,quantity:Math.min(10,line.quantity)});
 }
 return result;
}
export function total(cart){return sanitizeCart(cart).reduce((sum,line)=>sum+products.find(p=>p.id===line.id).price*line.quantity,0);}
export function filterProducts({category='Tout',query='',favoritesOnly=false,favorites=[],sort='selection'}={}){
 const normalize=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const search=normalize(query.trim());
 const result=products.filter(p=>(category==='Tout'||p.category===category)&&(!favoritesOnly||favorites.includes(p.id))&&normalize(`${p.name} ${p.category} ${p.color}`).includes(search));
 if(sort==='price-asc')result.sort((a,b)=>a.price-b.price);
 if(sort==='price-desc')result.sort((a,b)=>b.price-a.price);
 return result;
}
