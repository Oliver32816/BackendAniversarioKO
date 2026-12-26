import { isIPv4 } from 'node:net';

/** Red aproximada, sin guardar la dirección completa: 189.203.10.55 → 189.203.10.x */
export function redAproximada(ip = '') {
  const v4 = ip.replace(/^::ffff:/i, '');
  if (isIPv4(v4)) return v4.replace(/\.\d+$/, '.x');
  return v4 ? `${v4.split(':').slice(0, 3).join(':')}::x`.slice(0, 45) : 'desconocida';
}

/** Para contar intentos: en IPv6 cada casa recibe un bloque /64, así que se cuenta por bloque. */
export function redParaContar(ip = '') {
  const v4 = ip.replace(/^::ffff:/i, '');
  if (isIPv4(v4) || !v4.includes(':')) return v4;
  const [a, b = ''] = v4.split('::');
  const izq = a ? a.split(':') : [], der = b ? b.split(':') : [];
  const todo = v4.includes('::') ? [...izq, ...Array(Math.max(0, 8 - izq.length - der.length)).fill('0'), ...der] : izq;
  return todo.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':');
}

export function describirCliente(agente = '') {
  const dispositivo = /ipad|tablet/i.test(agente) ? 'tableta' : /mobi|android|iphone/i.test(agente) ? 'teléfono' : agente ? 'computadora' : 'desconocido';
  const navegador = /edg/i.test(agente) ? 'Edge' : /opr\//i.test(agente) ? 'Opera' : /samsungbrowser/i.test(agente) ? 'Samsung' : /firefox|fxios/i.test(agente) ? 'Firefox' : /chrome|crios/i.test(agente) ? 'Chrome' : /safari/i.test(agente) ? 'Safari' : 'otro';
  return { dispositivo, navegador };
}

export const ocultarCorreo = (c) => c.replace(/^(.).*(@.*)$/, '$1***$2');
