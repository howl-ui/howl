import { mount } from 'svelte'
import '../tokens.css'
import '../lib/arrive'
import Fx from './Fx.svelte'

const target = document.getElementById('app')
if (!target) throw new Error('#app is missing from fx/index.html')

mount(Fx, { target })
