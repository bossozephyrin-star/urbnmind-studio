import test from 'node:test';
import assert from 'node:assert/strict';
import {products,sanitizeCart,total,filterProducts} from '../dist/catalog.js';
test('Rejects corrupted storage and unknown variants',()=>{assert.deepEqual(sanitizeCart(null),[]);assert.deepEqual(sanitizeCart([null,{id:'bad',size:'S',quantity:1},{id:'tee-essential',size:'XXL',quantity:1},{id:'tee-essential',size:'S',quantity:-1},{id:'tee-essential',size:'S',quantity:1.5}]),[]);});
test('Merges duplicate lines and enforces quantity cap',()=>{assert.deepEqual(sanitizeCart([{id:'tee-essential',size:'M',quantity:9},{id:'tee-essential',size:'M',quantity:4}]),[{id:'tee-essential',size:'M',quantity:10}]);});
test('Calculates money in integer cents from trusted catalogue prices',()=>{assert.equal(total([{id:'tee-essential',size:'M',quantity:2,price:1},{id:'hoodie-studio',size:'L',quantity:1}]),14900);});
test('Filters combine category, query and favorites',()=>{assert.equal(filterProducts({query:'VÊSTE'}).length,1);assert.equal(filterProducts({category:'Femme',query:'veste'}).length,0);assert.deepEqual(filterProducts({favoritesOnly:true,favorites:['hoodie-studio']}).map(p=>p.id),['hoodie-studio']);});
test('Sort changes order without mutating source',()=>{const original=products.map(p=>p.id);const list=filterProducts({sort:'price-desc'});assert.equal(list[0].price,11900);assert.deepEqual(products.map(p=>p.id),original);});
test('Every catalogue image exists and every product has valid sizes',async()=>{const fs=await import('node:fs');for(const p of products){assert.ok(fs.existsSync(new URL('../dist/assets/'+p.image,import.meta.url)));assert.ok(p.sizes.length>0);assert.ok(Number.isInteger(p.price)&&p.price>0);}});
