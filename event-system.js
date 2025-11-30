// 1. EVENT BUS (Motor de mensajería)
const EventBus = (function() {
    const listeners = new Map();
    
    return {
        on: function(evento, callback) {
            if (!listeners.has(evento)) listeners.set(evento, new Set());
            listeners.get(evento).add(callback);
            return () => listeners.get(evento).delete(callback);
        },
        // CORRECCIÓN: Usamos el rest operator (...datos) para recibir N argumentos
        emit: function(evento, ...datos) {
            if (listeners.has(evento)) {
                listeners.get(evento).forEach(cb => {
                    try { cb(...datos); } catch (e) { console.error(e); }            
                });
            }
        }
    };
})();

// 2. SMART CACHE (Módulo con lógica LRU y TTL)
const SmartCache = (function(EventBus) {
    // Estado privado 
    const storage = new Map();
    const stats = {
        hits: 0,    // CORRECCIÓN: era 'hist'
        misses: 0,
        evictions: 0
    };

    // Configuración por defecto
    let config = {
        ttl: 5000, 
        maxSize: 3,  
        strategy: 'LRU'
    };

    // Funciones auxiliares privadas 
    function esExpirado(item) { // CORRECCIÓN: era 'exExpirado'
        return Date.now() > item.expiry;
    }

    function ejecutarEviction() {
        // Si no estamos llenos, no hacemos nada
        if (storage.size < config.maxSize) return;

        // CORRECCIÓN: Toda esta lógica debe estar DENTRO de la función
        const llaveAElminar = storage.keys().next().value;

        storage.delete(llaveAElminar);
        stats.evictions++;

        EventBus.emit('cache:eviction', {
            key: llaveAElminar,
            reason: 'Espacio lleno',
            strategy: config.strategy
        });
    }

    // API Pública 
    return {
        setConfig: function(opciones) {
            config = { ...config, ...opciones};
        },

        set: function(key, value, customTTL) {
            if (storage.has(key)) {
                storage.delete(key); // Borrar para actualizar posición (LRU)
            } else {
                ejecutarEviction(); // Verificar espacio si es nueva
            }

            const ttl = customTTL || config.ttl;
            const expiry = Date.now() + ttl;

            storage.set(key, { value, expiry });
        },

        // CORRECCIÓN: Faltaban los dos puntos ':'
        get: function(key) {
            // Caso 1: No existe
            if (!storage.has(key)) {
                stats.misses++;
                EventBus.emit('cache:miss', key);
                return null;
            }

            const item = storage.get(key);

            // Caso 2: Expirado 
            if (esExpirado(item)) {
                storage.delete(key);
                stats.misses++;
                EventBus.emit('cache:miss', key); 
                EventBus.emit('cache:expired', key);
                return null;
            }

            // Caso 3: Éxito
            stats.hits++;

            // Refrescar posición para LRU
            if (config.strategy === 'LRU') {
                storage.delete(key);
                storage.set(key, item);
            }

            EventBus.emit('cache:hit', key);
            return item.value;
        },

        getStats: function() {
            return {
                ...stats,
                itemsEnCache: storage.size,
                keys: Array.from(storage.keys()) 
            };
        },

        clear: function() {
            storage.clear();
            stats.hits = 0;
            stats.misses = 0;
            stats.evictions = 0;
            console.log('Cache vaciado');
        }
    };
})(EventBus);

// --- ZONA DE PRUEBAS ---

// CORRECCIÓN: 'cache:hit' estaba mal escrito como 'cacge'
EventBus.on('cache:hit', (key) => console.log(`🟢 HIT: ${key}`));
EventBus.on('cache:miss', (key) => console.log(`🔴 MISS: ${key}`));
EventBus.on('cache:eviction', (data) => console.log(`🗑️ EVICTION (${data.strategy}): Se eliminó '${data.key}'`));
EventBus.on('cache:expired', (key) => console.log(`⏰ EXPIRED: '${key}' murió por TTL`));

console.log('--- INICIO DE PRUEBAS ---');

// 1. Prueba de eviction (LRU)
console.log('\n1. Probando Estrategia LRU (Max 3 items)...');
SmartCache.set('A', 'Dato A');
SmartCache.set('B', 'Dato B');
SmartCache.set('C', 'Dato C'); 

// Accedemos a 'A' para que se vuelva el más reciente
SmartCache.get('A'); 

// Insertamos 'D'. Como 'A' se usó recién, el más viejo debería ser 'B'
SmartCache.set('D', 'Dato D'); 

console.log('Estado actual:', SmartCache.getStats());

// 2. Prueba de TTL
console.log('\n2. Probando TTL (Esperando 2 segundos, TTL es 1s)...');
SmartCache.set('Flash', 'Soy rápido', 1000); 

setTimeout(() => {
    // Al intentar leerlo, debe detectar que expiró
    const valor = SmartCache.get('Flash');
    console.log('Valor recuperado tras espera:', valor);
    console.log('Stats finales:', SmartCache.getStats());
}, 2000);