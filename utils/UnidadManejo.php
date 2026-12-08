<?php

class UnidadManejo
{
    public static function catalogo(Database $db, ?int $empresa): array
    {
        return $db->select(
            'SELECT id, nombre, abreviatura FROM unidades WHERE id_ferreteria = ? AND estatus = 1 ORDER BY nombre, id',
            [$empresa]
        );
    }

    public static function datosProducto(array $datos, array $catalogo, ?int $base): array
    {
        if (!array_key_exists('equivalencias_manejo', $datos)) {
            return [];
        }

        $entrada = $datos['equivalencias_manejo'];
        $filas = is_string($entrada) ? json_decode($entrada, true) : null;
        if (!is_array($filas) || !array_is_list($filas) || count($filas) > 30) {
            throw new InvalidArgumentException('La lista de unidades de manejo es inválida');
        }

        $unidades = array_column($catalogo, null, 'id');
        $equivalencias = [];
        foreach ($filas as $fila) {
            if (!is_array($fila)) {
                throw new InvalidArgumentException('La equivalencia es inválida');
            }
            $id = filter_var($fila['id_unidad'] ?? null, FILTER_VALIDATE_INT);
            $factor = $fila['factor'] ?? '';
            if (!isset($unidades[$id]) || $id === $base || isset($equivalencias[$id])
                || !is_scalar($factor) || !preg_match('/^\d{1,9}(?:\.\d{1,6})?$/D', (string)$factor)
                || (float)$factor <= 0) {
                throw new InvalidArgumentException('Indica una unidad distinta de la base, sin repetirla, y un factor positivo de hasta seis decimales');
            }
            $equivalencias[$id] = ['id_unidad' => $id, 'factor' => (string)$factor];
        }

        if ($equivalencias && !$base) {
            throw new InvalidArgumentException('Selecciona la unidad de inventario del producto');
        }

        return ['equivalencias_manejo' => $equivalencias ? json_encode(array_values($equivalencias)) : null];
    }

    public static function convertir($cantidad, array $config, array $unidades, bool $habilitado): array
    {
        $vacio = ['cantidad_manejo' => null, 'unidad_manejo' => null];
        if (!$habilitado) return $vacio;

        $preferida = (int)($config['id_unidad_manejo_preferida'] ?? 0);
        $seleccion = null;
        foreach (json_decode($config['equivalencias_manejo'] ?? '[]', true) ?: [] as $fila) {
            $id = (int)$fila['id_unidad'];
            if (!isset($unidades[$id]) || $id === (int)$config['id_unidad_base']) continue;

            $unidad = $unidades[$id];
            $equivalencia = [
                'cantidad_manejo' => number_format((float)$cantidad * (float)$fila['factor'], 6, '.', ''),
                'unidad_manejo' => $unidad['abreviatura'] ?: $unidad['nombre'],
            ];
            if ($id === $preferida) return $equivalencia;
            $seleccion ??= $equivalencia;
        }

        return $seleccion ?? $vacio;
    }
}
