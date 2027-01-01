// Augments the global ioBroker namespace with the type of this.config
declare global {
    namespace ioBroker {
        interface AdapterConfig {
            namespaces: string[];
            buttons: { enabled: boolean; id: string; profile: string }[];
            profiles: { name: string; windowMs: number; ignore: string }[];
            mappings: { profile: string; value: string; double: string; triple: string; quadruple: string }[];
        }
    }
}

export {};
